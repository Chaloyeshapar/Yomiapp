/**
 * The shared drive. Render only checks the password and hands back the R2 credentials; the
 * app then talks to R2 itself. The credentials are held in memory, never saved, and
 * dropped when the drive is closed, so the next visit asks for the password again.
 */
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

import type { R2Credentials } from './r2';
import { BUILTIN_R2_ID, parseAccountId } from './r2-utils';
import { r2AccessKeyKey, r2SecretKeyKey } from './secrets';
import { r2Store } from './store';
import type { R2Connection } from './types';

type CredentialsResponse = Partial<R2Credentials> & { expiresIn?: number; error?: string };

/** A sleeping Render service can take most of a minute to wake. */
const REQUEST_TIMEOUT_MS = 45_000;
const MAX_RETRIES = 2;
/** Used when the server does not say how long the credentials last. */
const DEFAULT_LIFE_S = 12 * 60 * 60;
const TOO_SLOW = 'The shared-drive server took too long to answer. Check your connection and try again.';
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function baseUrl(): string {
  const value = Constants.expoConfig?.extra?.sharedDriveBaseUrl;
  return typeof value === 'string' ? value.trim().replace(/\/+$/, '') : '';
}

// `storage` stays the same object while unlocked: screens reload when it changes.
let session: { storage: R2Connection; credentials: R2Credentials; expiresAt: number } | null = null;

export const hasSharedDrive = () => !!baseUrl();

export function lockSharedDrive() {
  session = null;
}

function openSession() {
  if (session && session.expiresAt <= Date.now()) session = null;
  return session;
}

export const sharedDriveIsUnlocked = () => !!openSession();
export const sharedDriveStorage = (): R2Connection | null => openSession()?.storage ?? null;

export function sharedDriveCredentials(): R2Credentials {
  const open = openSession();
  if (!open) throw new Error('Enter the shared-drive password to continue.');
  return open.credentials;
}

/** How long the credentials still work, which is also as long as a signed link can. */
export const sharedDriveSecondsLeft = () => Math.max(0, Math.floor(((openSession()?.expiresAt ?? 0) - Date.now()) / 1000));

/** Remove credentials saved by older builds that unlocked the shared bucket locally. */
export async function forgetLegacySharedR2Credentials(): Promise<void> {
  if (r2Store.get().some((item) => item.id === BUILTIN_R2_ID)) {
    r2Store.set((list) => list.filter((item) => item.id !== BUILTIN_R2_ID));
  }
  await Promise.all([
    SecureStore.deleteItemAsync(r2AccessKeyKey(BUILTIN_R2_ID)).catch(() => {}),
    SecureStore.deleteItemAsync(r2SecretKeyKey(BUILTIN_R2_ID)).catch(() => {}),
  ]);
}

async function requestCredentials(password: string): Promise<CredentialsResponse> {
  const rootUrl = baseUrl();
  if (!rootUrl) throw new Error('Shared storage is not configured. Set BASE_URL in the Expo environment.');
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(`${rootUrl}/api/shared-drive/credentials`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
        signal: controller.signal,
      });
      // Render answers with a gateway error while the service is still waking.
      if ([502, 503, 504].includes(response.status) && attempt < MAX_RETRIES) {
        await delay(1500 * (attempt + 1));
        continue;
      }
      const payload = (await response.json().catch(() => null)) as CredentialsResponse | null;
      if (controller.signal.aborted) throw new Error(TOO_SLOW);
      if (!response.ok) {
        throw new ServerError(
          payload?.error ||
            (response.status === 404
              ? 'The shared-drive server needs updating: it has no /api/shared-drive/credentials address yet.'
              : `Shared-drive request failed (HTTP ${response.status}).`),
        );
      }
      if (!payload) throw new ServerError('The shared-drive server returned an invalid response.');
      return payload;
    } catch (error) {
      if (error instanceof ServerError) throw error;
      if (attempt >= MAX_RETRIES) {
        throw new Error(controller.signal.aborted ? TOO_SLOW : 'Could not reach the shared-drive server. Check your internet connection and try again.');
      }
      await delay(600 * (attempt + 1));
    } finally {
      clearTimeout(timeout);
    }
  }
}

/** The server answered, so asking again would not help. */
class ServerError extends Error {}

/** Sends the password to Render and keeps the R2 credentials it returns until locked. */
export async function unlockSharedDrive(password: string): Promise<void> {
  lockSharedDrive();
  const result = await requestCredentials(password.trim());
  const accountId = parseAccountId(String(result.accountId ?? ''));
  const { bucket, accessKeyId, secretAccessKey, sessionToken, expiresIn = DEFAULT_LIFE_S } = result;
  if (!accountId || !bucket || !accessKeyId || !secretAccessKey || !(expiresIn > 0)) {
    throw new Error('The shared-drive server did not send usable storage credentials.');
  }
  session = {
    storage: { id: BUILTIN_R2_ID, name: 'Shared storage', accountId, bucket },
    credentials: { accountId, bucket, accessKeyId, secretAccessKey, sessionToken },
    expiresAt: Date.now() + expiresIn * 1000,
  };
}
