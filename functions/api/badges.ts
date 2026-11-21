
import {
  PROFILE_DATA,
  type BadgeItem,
} from '../../src/data/portfolioData';

import {
  consumeLimits,
  createUsageGate,
  tooManyRequests,
  type D1Database,
  type UsageDecision,
  type UsageGate,
} from '../_shared/usageLimits';

const CREDLY_USERNAME = 'ahmed-abdelgaffar';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const BASELINE_BADGES = PROFILE_DATA.badges;

interface BadgeCache {
  lastSyncTime: number;
  badges: BadgeItem[];
}

interface CredlyBadge {
  id?: string;
  name?: string;
  image_url?: string;
  issued_at_date?: string;
  issuer?: {
    entities?: Array<{
      entity?: {
        name?: string;
      };
    }>;
  };
  badge_template?: {
    name?: string;
    vanity_slug?: string;
    image_url?: string;
    description?: string;
    skills?: Array<{
      name?: string;
    }>;
  };
}

interface Env {
  API_LIMITS_DB?: D1Database;
  BADGES_SYNC_TOKEN?: string;
}

interface PagesFunctionContext {
  env: Env;
  request: Request;
}

interface SyncResult {
  badges: BadgeItem[];
  lastSyncTime: number;
  nextSyncTime: number;
  fromCache: boolean;
  error?: string;
}

let badgeCache: BadgeCache = {
  lastSyncTime: 0,
  badges: BASELINE_BADGES,
};

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/skill\s*badge/gi, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Preserve the actual issuing organization.
 * Do not infer the issuer from the badge title.
 */
export function normalizeIssuer(
  rawIssuer: string,
  curatedIssuer?: string,
): string {
  const issuer = rawIssuer.trim();

  if (!issuer) {
    return curatedIssuer?.trim() || 'Unknown Issuer';
  }

  // Normalize only known organization naming variants.
  if (/^(microsoft|microsoft corporation)$/i.test(issuer)) {
    return 'Microsoft';
  }

  if (/^(mongo(db)?|mongodb inc\.?)$/i.test(issuer)) {
    return 'MongoDB';
  }

  if (/^google( cloud)?$/i.test(issuer)) {
    return 'Google Cloud';
  }

  // All future providers retain their real Credly name.
  return issuer;
}

/**
 * Classify new credentials using their badge titles.
 * Curated certificates retain their manually defined category.
 */
export function inferBadgeCategory(
  title: string,
): BadgeItem['category'] {
  const normalized = title.toLowerCase();

  if (
    /\b(ai|llm|rag|copilot)\b|generative|machine learning|artificial intelligence|prompt/i.test(
      normalized,
    )
  ) {
    return 'AI & Generative Models';
  }

  if (
    /cloud|azure|aws|infrastructure|kubernetes|network/i.test(
      normalized,
    )
  ) {
    return 'Cloud & Systems';
  }

  if (
    /mongodb|database|schema|sql|data modeling/i.test(
      normalized,
    )
  ) {
    return 'Database Architecture';
  }

  return 'Programming & Development';
}

/**
 * Preserve local certificates that do not come from Credly.
 */
function mergeWithBaseline(
  badges: BadgeItem[],
): BadgeItem[] {
  const merged = [...badges];

  for (const baseline of BASELINE_BADGES) {
    const exists = merged.some(
      (badge) =>
        (
          baseline.credentialId &&
          badge.credentialId === baseline.credentialId
        ) ||
        normalizeTitle(badge.title) ===
          normalizeTitle(baseline.title),
    );

    if (!exists) {
      merged.push(baseline);
    }
  }

  return merged;
}

/**
 * Fetch public Credly badges and map them to the
 * portfolio's BadgeItem interface.
 */
async function fetchFromCredly(
  fetcher: typeof fetch,
): Promise<BadgeItem[]> {
  const response = await fetcher(
    `https://www.credly.com/users/${CREDLY_USERNAME}/badges.json`,
    {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; portfolio badge sync)',
        Accept: 'application/json',
      },
    },
  );

  if (!response.ok) {
    throw new Error(
      `Credly responded with status ${response.status}`,
    );
  }

  const payload: unknown = await response.json();

  const rawBadges = (
    payload as { data?: unknown } | null
  )?.data;

  if (!Array.isArray(rawBadges)) {
    throw new Error(
      'Credly returned an invalid badge list',
    );
  }

  const mapped = (rawBadges as CredlyBadge[]).flatMap(
    (item): BadgeItem[] => {
      const rawTitle =
        item.badge_template?.name ||
        item.name ||
        'Untitled Credly Badge';

      const cleanTitle = rawTitle
        .replace(/\s+skill\s+badge$/i, '')
        .trim();

      // Read the actual issuer from Credly.
      const issuerName =
        item.issuer?.entities
          ?.map((entry) => entry.entity?.name?.trim())
          .find(
            (name): name is string => Boolean(name),
          ) || '';

      // Find an existing manually curated version.
      const baseline = BASELINE_BADGES.find(
        (badge) =>
          (
            badge.credentialId &&
            item.id &&
            badge.credentialId === item.id
          ) ||
          normalizeTitle(badge.title) ===
            normalizeTitle(rawTitle) ||
          Boolean(
            item.badge_template?.vanity_slug &&
            badge.id.includes(
              item.badge_template.vanity_slug,
            ),
          ),
      );

      const issuer = normalizeIssuer(
        issuerName,
        baseline?.issuer,
      );

      const badgeImage =
        baseline?.badgeImage ||
        item.badge_template?.image_url ||
        item.image_url;

      // Never create entries without IDs or images.
      if (!item.id || !badgeImage) {
        return [];
      }

      return [
        {
          id: baseline?.id || `credly-${item.id}`,
          title: baseline?.title || cleanTitle,
          issuer,

          category:
            baseline?.category ||
            inferBadgeCategory(cleanTitle),

          date:
            item.issued_at_date ||
            baseline?.date ||
            'Recently Issued',

          badgeImage,

          ...(baseline?.pdfPath
            ? { pdfPath: baseline.pdfPath }
            : {}),

          verifyUrl:
            baseline?.verifyUrl ||
            `https://www.credly.com/badges/${item.id}`,

          credentialId: item.id,

          description:
            baseline?.description ||
            item.badge_template?.description ||
            `Verified certification issued by ${
              issuerName || issuer
            }.`,

          keySkills: (
            item.badge_template?.skills || []
          )
            .map((skill) => skill.name)
            .filter(
              (name): name is string => Boolean(name),
            )
            .slice(0, 5)
            .concat(baseline?.keySkills || [])
            .slice(0, 5),

          highlight: baseline?.highlight ?? false,
        },
      ];
    },
  );

  // Deduplicate received credentials.
  const seen = new Set<string>();

  return mapped.filter((badge) => {
    const key =
      badge.credentialId ||
      normalizeTitle(badge.title);

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

/**
 * Synchronize credentials, respecting the server cache.
 */
async function syncCredlyBadges(
  force: boolean,
  fetcher: typeof fetch,
): Promise<SyncResult> {
  const now = Date.now();

  if (
    !force &&
    badgeCache.lastSyncTime > 0 &&
    now - badgeCache.lastSyncTime < CACHE_TTL_MS &&
    badgeCache.badges.length > 0
  ) {
    return {
      badges: mergeWithBaseline(badgeCache.badges),
      lastSyncTime: badgeCache.lastSyncTime,
      nextSyncTime:
        badgeCache.lastSyncTime + CACHE_TTL_MS,
      fromCache: true,
    };
  }

  try {
    const badges = mergeWithBaseline(
      await fetchFromCredly(fetcher),
    );

    badgeCache = {
      lastSyncTime: now,
      badges,
    };

    return {
      badges,
      lastSyncTime: now,
      nextSyncTime: now + CACHE_TTL_MS,
      fromCache: false,
    };
  } catch (error: unknown) {
    console.error(
      '[Credly Sync] Failed to refresh badges:',
      error,
    );

    return {
      badges: mergeWithBaseline(badgeCache.badges),
      lastSyncTime: badgeCache.lastSyncTime || now,
      nextSyncTime: now + CACHE_TTL_MS,
      fromCache: true,
      error:
        'Credly badge refresh failed; showing the local baseline.',
    };
  }
}

/**
 * Public endpoint:
 * GET /api/badges
 *
 * Optional force refresh:
 * GET /api/badges?force=true
 */
export async function handleBadgesGet(
  request: Request,
  fetcher: typeof fetch = fetch,
  usageGate: UsageGate = createUsageGate(),
): Promise<Response> {
  const force =
    new URL(request.url).searchParams.get('force') ===
    'true';

  if (force) {
    let decision: UsageDecision;

    try {
      decision = await consumeLimits(
        usageGate,
        request,
        [
          {
            key: 'badges:force:ip:15m',
            limit: 1,
            windowMs: 15 * 60 * 1000,
          },
          {
            key: 'badges:force:ip:24h',
            limit: 4,
            windowMs: 24 * 60 * 60 * 1000,
          },
          {
            key: 'badges:force:global:1h',
            limit: 12,
            windowMs: 60 * 60 * 1000,
            global: true,
          },
        ],
      );
    } catch {
      console.error(
        '[Credly Sync] Usage protection is unavailable.',
      );

      return Response.json(
        {
          status: 'error',
          message:
            'Badge refresh is temporarily unavailable.',
        },
        { status: 503 },
      );
    }

    if (!decision.allowed) {
      return tooManyRequests(
        {
          status: 'rate_limited',
          message:
            'Badge refresh is temporarily limited. Please try again later.',
        },
        decision.retryAfterSeconds,
      );
    }
  }

  const result = await syncCredlyBadges(
    force,
    fetcher,
  );

  return Response.json({
    status: result.error ? 'fallback' : 'success',
    ...(result.error
      ? { syncError: result.error }
      : {}),
    username: CREDLY_USERNAME,
    totalBadges: result.badges.length,
    syncIntervalHours: 24,
    lastSyncTime: result.lastSyncTime,
    nextSyncTime: result.nextSyncTime,
    fromCache: result.fromCache,
    badges: result.badges,
  });
}

/**
 * Compare authentication token digests without
 * returning early on a character mismatch.
 */
async function tokensMatch(
  provided: string,
  expected: string,
): Promise<boolean> {
  const encoder = new TextEncoder();

  const [providedDigest, expectedDigest] =
    await Promise.all([
      crypto.subtle.digest(
        'SHA-256',
        encoder.encode(provided),
      ),
      crypto.subtle.digest(
        'SHA-256',
        encoder.encode(expected),
      ),
    ]);

  const providedBytes = new Uint8Array(
    providedDigest,
  );

  const expectedBytes = new Uint8Array(
    expectedDigest,
  );

  let difference = 0;

  for (
    let index = 0;
    index < providedBytes.length;
    index += 1
  ) {
    difference |=
      providedBytes[index] ^ expectedBytes[index];
  }

  return difference === 0;
}

/**
 * Protected endpoint:
 * POST /api/badges/sync
 *
 * Requires BADGES_SYNC_TOKEN.
 */
export async function handleBadgesSync(
  request: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
  usageGate: UsageGate = createUsageGate(
    env.API_LIMITS_DB,
  ),
): Promise<Response> {
  const expectedToken =
    env.BADGES_SYNC_TOKEN?.trim();

  if (
    !expectedToken ||
    expectedToken.length < 32 ||
    /^your_|^my_/i.test(expectedToken)
  ) {
    return Response.json(
      {
        status: 'error',
        reason: 'sync_unconfigured',
        message:
          'Badge synchronization is not configured.',
      },
      { status: 503 },
    );
  }

  let decision: UsageDecision;

  try {
    decision = await consumeLimits(
      usageGate,
      request,
      [
        {
          key: 'badges:sync-auth:ip:5m',
          limit: 10,
          windowMs: 5 * 60 * 1000,
        },
      ],
    );
  } catch {
    console.error(
      '[Credly Sync] Usage protection is unavailable.',
    );

    return Response.json(
      {
        status: 'error',
        reason: 'usage_limits_unavailable',
        message:
          'Badge synchronization is temporarily unavailable.',
      },
      { status: 503 },
    );
  }

  if (!decision.allowed) {
    return tooManyRequests(
      {
        status: 'rate_limited',
        message:
          'Badge synchronization is temporarily limited. Please try again later.',
      },
      decision.retryAfterSeconds,
    );
  }

  const authorization =
    request.headers.get('Authorization') || '';

  const match = /^Bearer\s+(.+)$/i.exec(
    authorization,
  );

  if (
    !match ||
    !(await tokensMatch(
      match[1].trim(),
      expectedToken,
    ))
  ) {
    return Response.json(
      {
        status: 'error',
        reason: 'unauthorized',
        message: 'Authorization is required.',
      },
      { status: 401 },
    );
  }

  try {
    decision = await consumeLimits(
      usageGate,
      request,
      [
        {
          key: 'badges:sync:ip:5m',
          limit: 1,
          windowMs: 5 * 60 * 1000,
        },
        {
          key: 'badges:sync:ip:24h',
          limit: 4,
          windowMs: 24 * 60 * 60 * 1000,
        },
        {
          key: 'badges:sync:global:1h',
          limit: 12,
          windowMs: 60 * 60 * 1000,
          global: true,
        },
      ],
    );
  } catch {
    console.error(
      '[Credly Sync] Usage protection is unavailable.',
    );

    return Response.json(
      {
        status: 'error',
        reason: 'usage_limits_unavailable',
        message:
          'Badge synchronization is temporarily unavailable.',
      },
      { status: 503 },
    );
  }

  if (!decision.allowed) {
    return tooManyRequests(
      {
        status: 'rate_limited',
        message:
          'Badge synchronization is temporarily limited. Please try again later.',
      },
      decision.retryAfterSeconds,
    );
  }

  const result = await syncCredlyBadges(
    true,
    fetcher,
  );

  if (result.error) {
    return Response.json(
      {
        status: 'error',
        message: result.error,
        totalBadges: result.badges.length,
        badges: result.badges,
      },
      { status: 502 },
    );
  }

  return Response.json({
    status: 'success',
    message:
      'Credly badges refreshed successfully',
    totalBadges: result.badges.length,
    lastSyncTime: result.lastSyncTime,
    nextSyncTime: result.nextSyncTime,
    badges: result.badges,
  });
}

/**
 * Cloudflare Pages Function entry point.
 */
export const onRequestGet = ({
  request,
  env,
}: PagesFunctionContext): Promise<Response> =>
  handleBadgesGet(
    request,
    fetch,
    createUsageGate(env.API_LIMITS_DB),
  );
