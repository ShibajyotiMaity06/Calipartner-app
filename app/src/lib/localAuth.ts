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

/**
 * Reads the authenticated user from the local in-memory/stored Supabase session (<0.1ms)
 * instead of firing a redundant /auth/v1/user HTTPS round-trip (150-500ms).
 * Postgres RLS still verifies the JWT signature on every request.
 * Falls back to auth.getUser() only if a client/mock lacks getSession().
 */
export async function getLocalSessionUser(
  client: AuthCapableClient,
): Promise<LocalSessionUser | null> {
  if (typeof client.auth?.getSession === 'function') {
    const res = await client.auth.getSession();
    if (!res?.error) {
      const user = res?.data?.session?.user;
      return user?.id ? user : null;
    }
    return null;
  }
  if (typeof client.auth?.getUser === 'function') {
    const res = await client.auth.getUser();
    if (!res?.error) {
      const user = res?.data?.user;
      return user?.id ? user : null;
    }
  }
  return null;
}

export async function getLocalSessionUserId(client: AuthCapableClient): Promise<string | null> {
  return (await getLocalSessionUser(client))?.id ?? null;
}
