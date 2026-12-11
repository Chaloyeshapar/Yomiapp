import fs from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

const EAS_PROJECT_SLUG = 'yomii';

function parseEnvLine(line: string): [string, string] | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;

  const withoutExport = trimmed.startsWith('export ')
    ? trimmed.slice(7).trim()
    : trimmed;
  const equalsIndex = withoutExport.indexOf('=');
  if (equalsIndex <= 0) return null;

  const key = withoutExport.slice(0, equalsIndex).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return null;

  let value = withoutExport.slice(equalsIndex + 1).trim();
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    value = value.slice(1, -1);
  } else {
    const commentIndex = value.indexOf(' #');
    if (commentIndex >= 0) value = value.slice(0, commentIndex).trim();
  }

  return [key, value];
}

function loadEnvFiles(): void {
  const mode = process.env.NODE_ENV === 'production' ? 'production' : 'development';
  const files = [`.env.${mode}.local`, '.env.local', `.env.${mode}`, '.env'];

  for (const file of files) {
    const fullPath = path.resolve(__dirname, file);
    if (!fs.existsSync(fullPath)) continue;

    const content = fs.readFileSync(fullPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const parsed = parseEnvLine(line);
      // Shell/EAS variables always take precedence over local env files.
      if (parsed && process.env[parsed[0]] === undefined) {
        process.env[parsed[0]] = parsed[1];
      }
    }
  }
}

function optionalEnv(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value || undefined;
}

function requireEnv(key: string): string {
  const value = optionalEnv(key);
  if (!value) {
    throw new Error(
      `Missing required Expo environment variable "${key}". Set it in your local .env file and in each EAS environment used by eas.json.`,
    );
  }
  return value;
}

function normalizeBaseUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('BASE_URL must be the root HTTPS URL of the Render shared-drive service.');
  }

  if (
    url.protocol !== 'https:' ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('BASE_URL must be a root HTTPS URL, for example https://your-service.onrender.com.');
  }

  return url.origin;
}

function requireEasProjectId(): string {
  // EAS_PROJECT_ID is used by local config resolution. The built-in fallback
  // covers the remote build worker after EAS has selected the linked project.
  const projectId = optionalEnv('EAS_PROJECT_ID') ?? optionalEnv('EAS_BUILD_PROJECT_ID');
  if (!projectId) {
    throw new Error(
      'Missing EAS_PROJECT_ID. Set the UUID of the existing Expo project with slug "yomii" in every EAS environment (development, preview and production).',
    );
  }

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)) {
    throw new Error(
      'EAS_PROJECT_ID must be the Expo project UUID, not the project slug. It must point to the existing Expo project with slug "yomii".',
    );
  }

  return projectId;
}

export default ({ config }: ConfigContext): ExpoConfig => {
  loadEnvFiles();

  // This project is already linked to the EAS project whose immutable slug is
  // "yomii". Keep the app slug independent from APP_NAME and npm package.json.
  if (config.slug && config.slug !== EAS_PROJECT_SLUG) {
    throw new Error(
      `Expo slug mismatch: app.json must use "${EAS_PROJECT_SLUG}" because EAS_PROJECT_ID points to that EAS project.`,
    );
  }

  const name = optionalEnv('APP_NAME') ?? config.name ?? 'Yomi';
  const version = optionalEnv('APP_VERSION') ?? config.version ?? '1.3.0';
  const owner = optionalEnv('APP_OWNER') ?? config.owner;
  const scheme = optionalEnv('APP_SCHEME') ?? EAS_PROJECT_SLUG;
  const iosBundleId = optionalEnv('IOS_BUNDLE_ID') ?? config.ios?.bundleIdentifier;
  const androidPackage = optionalEnv('ANDROID_PACKAGE') ?? config.android?.package;
  const easProjectId = requireEasProjectId();
  const sharedDriveBaseUrl = normalizeBaseUrl(optionalEnv('BASE_URL'));

  if (!iosBundleId) {
    throw new Error('Missing IOS_BUNDLE_ID. Set the existing iOS bundle identifier in each EAS environment.');
  }
  if (!androidPackage) {
    throw new Error('Missing ANDROID_PACKAGE. Set the existing Android application ID in each EAS environment.');
  }

  const plugins = (config.plugins ?? []).map((plugin) => {
    const pluginName = Array.isArray(plugin) ? plugin[0] : plugin;
    if (pluginName === 'expo-media-library') {
      const existingOptions =
        Array.isArray(plugin) && typeof plugin[1] === 'object' && plugin[1] ? plugin[1] : {};

      return [
        'expo-media-library',
        {
          ...existingOptions,
          photosPermission: `${name} needs access to your videos to show and play them.`,
          savePhotosPermission: `${name} saves downloaded R2 videos to your photo library when gallery downloads are enabled.`,
        },
      ] as NonNullable<ExpoConfig['plugins']>[number];
    }

    return plugin;
  });

  const extra = { ...(config.extra ?? {}) };
  // Do not carry obsolete or server-only values into the public Expo config.
  delete extra.builtinR2;
  delete extra.sharedDriveBaseUrl;

  return {
    ...config,
    name,
    slug: EAS_PROJECT_SLUG,
    ...(owner ? { owner } : {}),
    version,
    scheme,
    runtimeVersion: {
      policy: 'appVersion',
    },
    updates: {
      ...config.updates,
      url: `https://u.expo.dev/${easProjectId}`,
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 0,
    },
    ios: {
      ...config.ios,
      bundleIdentifier: iosBundleId,
    },
    android: {
      ...config.android,
      package: androidPackage,
    },
    plugins,
    extra: {
      ...extra,
      ...(sharedDriveBaseUrl ? { sharedDriveBaseUrl } : {}),
      eas: {
        ...(typeof extra.eas === 'object' && extra.eas ? extra.eas : {}),
        projectId: easProjectId,
      },
    },
  };
};
