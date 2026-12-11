import * as Updates from 'expo-updates';

import { explainUpdateError, hasNothingPublished, isConnectionError } from './ota-errors';

export type OtaStatus = {
  enabled: boolean;
  channel: string | null;
  runtimeVersion: string | null;
  updateId: string | null;
  createdAt: Date | null;
  isEmbeddedLaunch: boolean;
  isEmergencyLaunch: boolean;
};

export function getOtaStatus(): OtaStatus {
  return {
    enabled: !__DEV__ && Updates.isEnabled,
    channel: Updates.channel,
    runtimeVersion: Updates.runtimeVersion,
    updateId: Updates.updateId,
    createdAt: Updates.createdAt,
    isEmbeddedLaunch: Updates.isEmbeddedLaunch,
    isEmergencyLaunch: Updates.isEmergencyLaunch,
  };
}

export type OtaCheckResult =
  | { status: 'updated' }
  | { status: 'up-to-date' }
  | { status: 'unavailable'; reason: string }
  | { status: 'error'; message: string };

const text = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function checkAndFetch(): Promise<OtaCheckResult> {
  const check = await Updates.checkForUpdateAsync();
  // A rollback is published as its own instruction, not as an available update.
  if (!check.isAvailable && !check.isRollBackToEmbedded) {
    if (check.reason === Updates.UpdateCheckResultNotAvailableReason.UPDATE_PREVIOUSLY_FAILED) {
      return { status: 'unavailable', reason: 'The newest update failed to start on this phone earlier, so it was skipped. It will update again when a newer one is published.' };
    }
    return { status: 'up-to-date' };
  }
  const fetched = await Updates.fetchUpdateAsync();
  return fetched.isNew || fetched.isRollBackToEmbedded ? { status: 'updated' } : { status: 'up-to-date' };
}

export async function checkAndFetchOtaUpdate(): Promise<OtaCheckResult> {
  if (__DEV__) {
    return { status: 'unavailable', reason: 'Over-the-air updates only run in preview or release builds.' };
  }
  if (!Updates.isEnabled) {
    return { status: 'unavailable', reason: 'Updates are not enabled in this build.' };
  }
  try {
    try {
      return await checkAndFetch();
    } catch (error) {
      // Mobile connections often drop the first request.
      if (!isConnectionError(text(error))) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return await checkAndFetch();
    }
  } catch (error) {
    // Nothing published to this channel yet means there is nothing newer to get.
    if (hasNothingPublished(text(error))) return { status: 'up-to-date' };
    return { status: 'error', message: explainUpdateError(text(error), Updates.channel) };
  }
}

export async function reloadWithOtaUpdate(): Promise<void> {
  if (__DEV__ || !Updates.isEnabled) return;
  // If the restart is refused, the downloaded update still applies on the next launch.
  await Updates.reloadAsync().catch((error) => console.warn('Could not restart into the update', error));
}
