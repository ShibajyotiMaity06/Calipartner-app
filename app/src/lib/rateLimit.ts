/**
 * Automatic client-side rate limiting & in-flight deduplication for important user actions.
 */
const activeKeys = new Set<string>();
const lastTriggeredAt = new Map<string, number>();

export function createActionGuard(cooldownMs = 600) {
  let inFlight = false;
  let lastAt = 0;

  return async function runGuarded<T>(fn: () => Promise<T> | T): Promise<T | undefined> {
    const now = Date.now();
    if (inFlight || now - lastAt < cooldownMs) {
      return undefined;
    }
    inFlight = true;
    lastAt = now;
    try {
      return await fn();
    } finally {
      inFlight = false;
    }
  };
}

export async function runWithActionRateLimit<T>(
  key: string,
  cooldownMs: number,
  fn: () => Promise<T> | T,
): Promise<T | undefined> {
  const now = Date.now();
  const prev = lastTriggeredAt.get(key) ?? 0;
  if (activeKeys.has(key) || now - prev < cooldownMs) {
    return undefined;
  }
  activeKeys.add(key);
  lastTriggeredAt.set(key, now);
  try {
    return await fn();
  } finally {
    activeKeys.delete(key);
  }
}

export function resetActionRateLimit(key?: string): void {
  if (key) {
    activeKeys.delete(key);
    lastTriggeredAt.delete(key);
    return;
  }
  activeKeys.clear();
  lastTriggeredAt.clear();
}
