
import { useState, useEffect, useCallback, useRef } from 'react';
import type { BadgeItem } from '../data/portfolioData';
import { PROFILE_DATA } from '../data/portfolioData';

const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;

type SyncStatus = 'idle' | 'success' | 'error';

type BadgesApiResponse = {
  status: 'success' | 'fallback' | 'error';
  badges: BadgeItem[];
  lastSyncTime: number;
  nextSyncTime: number;
};

function isBadgeItem(value: unknown): value is BadgeItem {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const entry = value as Record<string, unknown>;

  return (
    typeof entry.id === 'string' &&
    typeof entry.title === 'string' &&
    typeof entry.issuer === 'string' &&
    typeof entry.category === 'string' &&
    typeof entry.date === 'string' &&
    typeof entry.badgeImage === 'string' &&
    typeof entry.description === 'string' &&
    Array.isArray(entry.keySkills) &&
    entry.keySkills.every(
      (skill: unknown) => typeof skill === 'string',
    ) &&
    typeof entry.highlight === 'boolean'
  );
}

function isBadgesApiResponse(
  value: unknown,
): value is BadgesApiResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const body = value as Record<string, unknown>;

  return (
    (
      body.status === 'success' ||
      body.status === 'fallback' ||
      body.status === 'error'
    ) &&
    Array.isArray(body.badges) &&
    body.badges.every(isBadgeItem) &&
    typeof body.lastSyncTime === 'number' &&
    typeof body.nextSyncTime === 'number'
  );
}

export function useCredlySync() {
  const [badges, setBadges] = useState<BadgeItem[]>(
    PROFILE_DATA.badges,
  );

  const [lastSyncTime, setLastSyncTime] = useState<number>(0);
  const [nextSyncTime, setNextSyncTime] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const [syncStatus, setSyncStatus] =
    useState<SyncStatus>('idle');

  const requestController = useRef<AbortController | null>(null);

  const fetchBadges = useCallback(
    async (force = false): Promise<void> => {
      // Cancel previous unfinished request.
      requestController.current?.abort();

      const controller = new AbortController();
      requestController.current = controller;

      setIsSyncing(true);

      try {
        const response = await fetch(
          force ? '/api/badges?force=true' : '/api/badges',
          {
            signal: controller.signal,
            headers: {
              Accept: 'application/json',
            },
          },
        );

        if (!response.ok) {
          throw new Error(
            `Badge API returned HTTP ${response.status}`,
          );
        }

        const payload: unknown = await response.json();

        if (!isBadgesApiResponse(payload)) {
          throw new Error(
            'Badge API returned an invalid payload',
          );
        }

        if (payload.badges.length > 0) {
          setBadges(payload.badges);
        }

        setLastSyncTime(payload.lastSyncTime);
        setNextSyncTime(payload.nextSyncTime);

        setSyncStatus(
          payload.status === 'success'
            ? 'success'
            : 'error',
        );
      } catch (error: unknown) {
        if (controller.signal.aborted) {
          return;
        }

        const message =
          error instanceof Error
            ? error.message
            : 'Unknown badge synchronization error';

        console.warn(
          '[Credly Client] Keeping current badges:',
          message,
        );

        setSyncStatus('error');
      } finally {
        if (requestController.current === controller) {
          requestController.current = null;
          setIsSyncing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    void fetchBadges();

    // Normal refresh respects the backend cache.
    // Forced refresh is reserved for explicit requests.
    const interval = setInterval(() => {
      void fetchBadges();
    }, SYNC_INTERVAL_MS);

    return () => {
      clearInterval(interval);
      requestController.current?.abort();
    };
  }, [fetchBadges]);

  const syncNow = useCallback(
    () => fetchBadges(true),
    [fetchBadges],
  );

  return {
    badges,
    isSyncing,
    syncStatus,
    lastSyncTime,
    nextSyncTime,
    syncNow,
    totalBadges: badges.length,
  };
}
