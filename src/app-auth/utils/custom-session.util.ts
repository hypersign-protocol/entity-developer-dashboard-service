import { Context } from 'src/supported-service/services/iServiceList';
import { redisClient } from 'src/utils/redis.provider';
import { generateHash } from 'src/utils/utils';

// Tokens requested with an explicit permission list get one Redis session per
// (app, grant type, permission set), so they never share or overwrite the
// default customer session. A per-app index lets them be updated and revoked.

const customSessionIndexKey = (appId: string) => `app:custom-sessions:${appId}`;

export const customSessionId = (
  appId: string,
  grantType: string,
  permissions: string[],
): string =>
  generateHash(
    `${appId}_${Context.customer}_${grantType}_custom_${[...permissions]
      .sort()
      .join(',')}`,
  );

// Indexes the session and returns the TTL it must be stored with. The TTL never
// shrinks, so a short-lived token can't cut off a longer one on the same session.
export async function trackCustomSession(
  appId: string,
  sessionId: string,
  tokenTtlSeconds: number,
): Promise<number> {
  const indexKey = customSessionIndexKey(appId);
  const [sessionTtl, indexTtl] = await Promise.all([
    redisClient.ttl(sessionId),
    redisClient.ttl(indexKey),
  ]);
  const ttl = Math.max(sessionTtl, tokenTtlSeconds);
  await redisClient.sadd(indexKey, sessionId);
  await redisClient.expire(indexKey, Math.max(indexTtl, ttl));
  return ttl;
}

export async function updateCustomSessions(
  appId: string,
  updatedFields: Record<string, unknown>,
): Promise<void> {
  const sessionIds = await redisClient.smembers(customSessionIndexKey(appId));
  await Promise.all(
    sessionIds.map(async (sessionId) => {
      const session = await redisClient.get(sessionId);
      if (!session) return;
      // XX: don't recreate (without a TTL) a session that expired meanwhile.
      await redisClient.set(
        sessionId,
        JSON.stringify({ ...JSON.parse(session), ...updatedFields }),
        'KEEPTTL',
        'XX',
      );
    }),
  );
}

export async function revokeCustomSessions(appId: string): Promise<void> {
  const indexKey = customSessionIndexKey(appId);
  const sessionIds = await redisClient.smembers(indexKey);
  await redisClient.del(...sessionIds, indexKey);
}
