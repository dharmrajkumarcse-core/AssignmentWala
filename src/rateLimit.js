/**
 * In-memory sliding-window rate limiter and per-sender cooldown tracker.
 * Prevents brute-force auth attempts and enforces the 30-second chat cooldown.
 */

export function createRateLimiter({ windowMs, maxRequests }) {
  const buckets = new Map();

  function prune(now) {
    if (buckets.size < 500) return;
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, fresh);
      }
    }
  }

  return {
    consume(key, now = Date.now()) {
      prune(now);
      const list = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
      if (list.length >= maxRequests) {
        const oldest = list[0];
        const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
        buckets.set(key, list);
        return { allowed: false, retryAfterSeconds };
      }
      list.push(now);
      buckets.set(key, list);
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

export function createCooldownTracker(cooldownMs = 30_000) {
  const lastSentAt = new Map();

  function prune(now) {
    if (lastSentAt.size < 500) return;
    for (const [key, ts] of lastSentAt.entries()) {
      if (now - ts >= cooldownMs) {
        lastSentAt.delete(key);
      }
    }
  }

  return {
    check(keys, now = Date.now()) {
      prune(now);
      let maxRemainingMs = 0;

      for (const key of keys) {
        if (!key) continue;
        const previous = lastSentAt.get(key);
        if (previous !== undefined) {
          const elapsed = now - previous;
          if (elapsed < cooldownMs) {
            maxRemainingMs = Math.max(maxRemainingMs, cooldownMs - elapsed);
          }
        }
      }

      if (maxRemainingMs > 0) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil(maxRemainingMs / 1000)),
        };
      }

      return { allowed: true, retryAfterSeconds: 0 };
    },

    mark(keys, now = Date.now()) {
      for (const key of keys) {
        if (key) lastSentAt.set(key, now);
      }
    },
  };
}

