import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { Session } from '@supabase/supabase-js';
import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  online: true,
  session: null as Session | null,
  error: null as Error | null,
  callback: null as ((event: string, session: Session | null) => unknown) | null,
  appState: null as ((status: string) => void) | null,
  storage: new Map<string, string>(),
  profileError: false,
  timezone: undefined as string | undefined,
  updateTimezone: vi.fn(),
  startRefresh: vi.fn(),
  stopRefresh: vi.fn(),
  signUp: vi.fn(async () => ({
    data: { session: null, user: { id: 'new-user' } },
    error: null,
  })),
  signInWithPassword: vi.fn(async () => ({
    data: { user: { id: 'returning-user' } },
    error: null,
  })),
  resetPasswordForEmail: vi.fn(async () => ({ error: null })),
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Linking: {
    addEventListener: () => ({ remove: vi.fn() }),
    getInitialURL: async () => null,
    openURL: vi.fn(async () => true),
  },
  AppState: {
    currentState: 'active',
    addEventListener: (_event: string, handler: (status: string) => void) => {
      state.appState = handler;
      return { remove: vi.fn() };
    },
  },
}));
vi.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: state.online }),
}));
vi.mock('@/lib/secureStore', () => ({
  secureStoreAdapter: {
    getItem: async (key: string) => state.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      state.storage.set(key, value);
    },
    removeItem: async (key: string) => {
      state.storage.delete(key);
    },
  },
}));
vi.mock('@/lib/supabase', () => ({
  AUTH_STORAGE_KEY: 'auth-token',
  sessionStorage: { getItem: async (key: string) => state.storage.get(key) ?? null },
  getSupabase: () => ({
    auth: {
      getSession: async () => ({ data: { session: state.session }, error: state.error }),
      onAuthStateChange: (callback: typeof state.callback) => {
        state.callback = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      startAutoRefresh: state.startRefresh,
      stopAutoRefresh: state.stopRefresh,
      signUp: state.signUp,
      signInWithPassword: state.signInWithPassword,
      resetPasswordForEmail: state.resetPasswordForEmail,
    },
    from: () => ({
      update: (values: unknown) => ({
        eq: async (_key: string, id: string) => {
          state.updateTimezone(values, id);
          return { error: null };
        },
      }),
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: state.profileError
              ? null
              : {
                  id: state.session?.user.id,
                  nickname: 'Saved user',
                  username: 'saved',
                  timezone: state.timezone,
                },
            error: state.profileError ? { message: 'Network unavailable' } : null,
          }),
        }),
      }),
    }),
  }),
}));
vi.mock('@/db', () => ({ getDb: vi.fn() }));
vi.mock('@/services/guestMigration', () => ({ migrateGuestData: vi.fn() }));
import { AuthProvider, useAuth } from './AuthContext';

let renderer: ReactTestRenderer;
let auth: ReturnType<typeof useAuth>;
const session = {
  user: { id: 'returning-user' },
  access_token: 'expired',
  refresh_token: 'saved-refresh',
  expires_at: 1,
} as Session;
function Probe() {
  auth = useAuth();
  return null;
}
async function mount() {
  await act(async () => {
    renderer = create(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  state.storage.clear();
  state.online = true;
  state.session = session;
  state.error = null;
  state.profileError = false;
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
});

describe('returning user sessions', () => {
  it('exposes a failed profile load for retry and clears it after recovery', async () => {
    state.profileError = true;
    await mount();
    expect(auth.profileError).toBe('Network unavailable');
    expect(auth.needsProfileSetup).toBe(false);
    state.profileError = false;
    await act(async () => {
      await auth.refreshProfile();
    });
    expect(auth.profileError).toBeNull();
    expect(auth.profile?.nickname).toBe('Saved user');
  });
  it('restores a session without sending another auth request', async () => {
    await mount();
    expect(auth.user?.id).toBe('returning-user');
    expect(auth.isLoading).toBe(false);
    expect(state.signUp).not.toHaveBeenCalled();
    expect(state.signInWithPassword).not.toHaveBeenCalled();
    let callbackResult: unknown;
    await act(async () => {
      callbackResult = state.callback?.('TOKEN_REFRESHED', session);
    });
    expect(callbackResult).toBeUndefined(); // The listener must not await database/profile calls.
  });

  it('retains offline identity and cached profile when an expired token cannot be refreshed', async () => {
    state.session = null;
    state.error = new AuthRetryableFetchError('Offline', 0);
    state.profileError = true;
    state.storage.set('auth-token', JSON.stringify(session));
    state.storage.set(
      'calipartner.profile.returning-user',
      JSON.stringify({ id: 'returning-user', nickname: 'Remembered' }),
    );
    await mount();
    expect(auth.user?.id).toBe('returning-user');
    expect(auth.profile?.nickname).toBe('Remembered');
    expect(auth.needsProfileSetup).toBe(false);
  });

  it('does not restore a cached session rejected by the server', async () => {
    state.session = null;
    state.error = new Error('Refresh token revoked');
    state.storage.set('auth-token', JSON.stringify(session));
    await mount();
    expect(auth.user).toBeNull();
  });

  it('starts refresh on foreground and stops it in the background', async () => {
    await mount();
    expect(state.startRefresh).toHaveBeenCalled();
    await act(async () => {
      state.appState?.('background');
    });
    expect(state.stopRefresh).toHaveBeenCalled();
    const starts = state.startRefresh.mock.calls.length;
    await act(async () => {
      state.appState?.('active');
    });
    expect(state.startRefresh.mock.calls.length).toBeGreaterThan(starts);
  });

  it('supports email and password sign up, sign in, and password reset while blocking disposable emails', async () => {
    await mount();
    const bad = await auth.signUpWithPassword('person@mailinator.com', 'password123');
    expect(bad.error?.message).toBe('DISPOSABLE_EMAIL');
    expect(state.signUp).not.toHaveBeenCalled();

    const ok = await auth.signUpWithPassword('new@example.com', 'password123');
    expect(state.signUp).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'new@example.com', password: 'password123' }),
    );
    expect(ok).toEqual({ error: null, needsEmailConfirmation: true });

    await act(async () => {
      await auth.signInWithPassword('person@example.com', 'password123');
    });
    expect(state.signInWithPassword).toHaveBeenLastCalledWith({
      email: 'person@example.com',
      password: 'password123',
    });

    await act(async () => {
      await auth.resetPassword('person@example.com');
    });
    expect(state.resetPasswordForEmail).toHaveBeenCalledWith(
      'person@example.com',
      expect.any(Object),
    );
  });
});

it('repairs a stale stored time zone using an owner-scoped acknowledged update', async () => {
  state.session = session;
  state.timezone = 'UTC';
  const options = new Intl.DateTimeFormat().resolvedOptions();
  const spy = vi
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({ ...options, timeZone: 'America/New_York' });
  try {
    await mount();
    expect(state.updateTimezone).toHaveBeenCalledWith(
      { timezone: 'America/New_York' },
      session.user.id,
    );
    expect(auth.profile?.timezone).toBe('America/New_York');
    expect(JSON.parse(state.storage.get('calipartner.profile.' + session.user.id)!).timezone).toBe(
      'America/New_York',
    );
  } finally {
    spy.mockRestore();
    state.timezone = undefined;
  }
});
