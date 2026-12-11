import fs from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

function parseEnvLine(line: string): [string, string] | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const withoutExport = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
  const eq = withoutExport.indexOf('=');
  if (eq <= 0) return null;
  const key = withoutExport.slice(0, eq).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return null;
  let value = withoutExport.slice(eq + 1).trim();
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    value = value.slice(1, -1);
  } else {
    const commentIdx = value.indexOf(' #');
    if (commentIdx >= 0) value = value.slice(0, commentIdx).trim();
  }
  return [key, value];
}

function loadEnvFiles() {
  const mode = process.env.NODE_ENV === 'production' ? 'production' : 'development';
  const files = [`.env.${mode}.local`, '.env.local', `.env.${mode}`, '.env'];
  for (const file of files) {
    const fullPath = path.resolve(__dirname, file);
    if (!fs.existsSync(fullPath)) continue;
    const content = fs.readFileSync(fullPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const parsed = parseEnvLine(line);
      if (parsed && process.env[parsed[0]] === undefined) {
        process.env[parsed[0]] = parsed[1];
      }
    }
  }
}

function requireEnv(key: string): string {
  const value = process.env[key]?.trim();
  if (!value) {
    throw new Error(`Missing required Expo environment variable: ${key}`);
  }
  return value;
}

function optionalEnv(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value || undefined;
}

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default ({ config }: ConfigContext): ExpoConfig => {
  loadEnvFiles();

  const name = requireEnv('APP_NAME');
  const slug = optionalEnv('APP_SLUG') ?? toSlug(name);
  if (!slug) {
    throw new Error('Could not derive APP_SLUG from APP_NAME; set APP_SLUG explicitly.');
  }
  const owner = requireEnv('APP_OWNER');
  const version = requireEnv('APP_VERSION');
  const scheme = optionalEnv('APP_SCHEME') ?? slug;
  const iosBundleId = requireEnv('IOS_BUNDLE_ID');
  const androidPackage = requireEnv('ANDROID_PACKAGE');
  const easProjectId = requireEnv('EAS_PROJECT_ID');
  const sharedDriveBaseUrl = optionalEnv('BASE_URL');

  const plugins = (config.plugins ?? []).map((plugin) => {
    const pluginName = Array.isArray(plugin) ? plugin[0] : plugin;
    if (pluginName === 'expo-media-library') {
      const existingOpts = Array.isArray(plugin) && typeof plugin[1] === 'object' && plugin[1] ? plugin[1] : {};
      return [
        'expo-media-library',
        {
          ...existingOpts,
          photosPermission: `${name} needs access to your videos to show and play them.`,
          savePhotosPermission: `${name} saves downloaded R2 videos to your photo library when gallery downloads are enabled.`,
        },
      ] as NonNullable<ExpoConfig['plugins']>[number];
    }
    return plugin;
  });

  return {
    ...config,
    name,
    slug,
    owner,
    version,
    scheme,
    runtimeVersion: {
      policy: 'appVersion',
    },
    updates: {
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
      ...config.extra,
      ...(sharedDriveBaseUrl ? { sharedDriveBaseUrl } : {}),
      eas: {
        ...(typeof config.extra?.eas === 'object' && config.extra.eas ? config.extra.eas : {}),
        projectId: easProjectId,
      },
    },
  };
};
