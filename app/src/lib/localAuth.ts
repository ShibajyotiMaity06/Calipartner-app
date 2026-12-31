export interface LocalSessionUser {
  id: string;
  email?: string;
}

export interface AuthCapableClient {
  auth?: {
    getSession?: () => Promise<{
      data?: { session?: { user?: LocalSessionUser | null } | null };
      error?: unknown;
    }>;
    getUser?: () => Promise<{
      data?: { user?: LocalSessionUser | null };
      error?: unknown;
    }>;
  };
}

export type LocalSessionResult =
  | { status: 'authenticated'; user: LocalSessionUser }
  | { status: 'signed_out'; user: null }
  | { status: 'error'; user: null; error: unknown };

/**
 * Reads the authenticated user from the local in-memory/stored Supabase session (<0.1ms)
 * instead of firing a redundant /auth/v1/user HTTPS round-trip (150-500ms).
 * Postgres RLS still verifies the JWT signature on every request.
 * Falls back to auth.getUser() only if a client/mock lacks getSession().
 * Preserves error vs signed_out status so callers don't wipe cached entitlements on transient errors.
 */
export async function getLocalSessionResult(
  client: AuthCapableClient,
): Promise<LocalSessionResult> {
  if (typeof client.auth?.getSession === 'function') {
    const res = await client.auth.getSession();
    if (res?.error) return { status: 'error', user: null, error: res.error };
    const user = res?.data?.session?.user;
    return user?.id ? { status: 'authenticated', user } : { status: 'signed_out', user: null };
  }
  if (typeof client.auth?.getUser === 'function') {
    const res = await client.auth.getUser();
    if (res?.error) return { status: 'error', user: null, error: res.error };
    const user = res?.data?.user;
    return user?.id ? { status: 'authenticated', user } : { status: 'signed_out', user: null };
  }
  return { status: 'signed_out', user: null };
}

export async function getLocalSessionUser(
  client: AuthCapableClient,
): Promise<LocalSessionUser | null> {
  const result = await getLocalSessionResult(client);
  return result.status === 'authenticated' ? result.user : null;
}

export async function getLocalSessionUserId(client: AuthCapableClient): Promise<string | null> {
  return (await getLocalSessionUser(client))?.id ?? null;
}
