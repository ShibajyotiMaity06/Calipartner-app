import { invalidateReadCache } from '@/services/readCache';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { isAuthRetryableFetchError, type Session, type User } from '@supabase/supabase-js';
import {
  isDisposableEmail,
  type CreateProfileInput,
  type Profile,
  type UpdateProfileInput,
} from '@calipartner/core';
import { getDb } from '@/db';
import { createLogger } from '@/lib/logger';
import { AUTH_STORAGE_KEY, getSupabase, sessionStorage } from '@/lib/supabase';
import { env } from '@/lib/env';
import { secureStoreAdapter } from '@/lib/secureStore';
import { readOfflineSession } from '@/services/sessionPersistence';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { migrateGuestData } from '@/services/guestMigration';

const log = createLogger('auth-context');

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  isLoading: boolean;
  isGuest: boolean;
  needsProfileSetup: boolean;
  profileError: string | null;
  signUpWithPassword: (
    email: string,
    password: string,
  ) => Promise<{ error: Error | null; needsEmailConfirmation?: boolean }>;
  verifySignupEmailCode?: (email: string, code: string) => Promise<{ error: Error | null }>;
  resendSignupEmailCode?: (email: string) => Promise<{ error: Error | null }>;
  signInWithPassword: (email: string, password: string) => Promise<{ error: Error | null }>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  verifyPasswordResetCode: (
    email: string,
    code: string,
    newPassword: string,
  ) => Promise<{ error: Error | null }>;
  signInWithGoogle: () => Promise<{ error: Error | null }>;
  signInWithApple: () => Promise<{ error: Error | null }>;
  continueAsGuest: () => void;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ error: Error | null }>;
  createProfile: (input: CreateProfileInput) => Promise<{ error: Error | null }>;
  updateProfile: (input: UpdateProfileInput) => Promise<{ error: Error | null }>;
  changeUsername: (newUsername: string) => Promise<{ error: Error | null }>;
  updateEmail: (newEmail: string) => Promise<{ error: Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
  refreshProfile: () => Promise<void>;
}

function parseOAuthParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const parts = url.split(/[?#]/).slice(1);
  for (const part of parts) {
    if (!part) continue;
    for (const pair of part.split('&')) {
      if (!pair) continue;
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const key = decodeURIComponent(pair.slice(0, eq));
      const value = decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' '));
      params[key] = value;
    }
  }
  return params;
}

function isOAuthCallbackUrl(url: string): boolean {
  return url.startsWith('calipartner://auth/callback') || url.includes('auth/callback');
}

function getAuthRedirectUrl(): string | undefined {
  const browserOrigin =
    typeof globalThis !== 'undefined' && 'window' in globalThis
      ? (globalThis as unknown as { window: { location: { origin: string } } }).window?.location
          ?.origin
      : undefined;
  return Platform.OS === 'web'
    ? browserOrigin
      ? `${browserOrigin}/`
      : undefined
    : 'calipartner://auth/callback';
}

function formatAuthError(rawMsg: string): Error {
  if (
    rawMsg.toLowerCase().includes('security purposes') ||
    rawMsg.toLowerCase().includes('rate limit') ||
    rawMsg.toLowerCase().includes('seconds')
  ) {
    const match = rawMsg.match(/(\d+)\s*sec/i);
    const parsedSecs = match && match[1] ? parseInt(match[1], 10) : 30;
    const cappedSecs = Math.min(30, Math.max(5, parsedSecs));
    return new Error(`Retry after ${cappedSecs} seconds`);
  }
  return new Error(rawMsg);
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGuest, setIsGuest] = useState(false);
  const [profileCheckedUserId, setProfileCheckedUserId] = useState<string | null>(null);
  const activeUserId = useRef<string | null>(null);
  const { isOnline } = useNetworkStatus();

  const fetchProfile = useCallback(
    async (userId: string) => {
      const cacheKey = `calipartner.profile.${userId}`;
      setProfileError(null);
      let hasCachedProfile = false;
      try {
        const cached = await secureStoreAdapter.getItem(cacheKey);
        if (activeUserId.current !== userId) return;
        if (cached) {
          hasCachedProfile = true;
          setProfile(JSON.parse(cached) as Profile);
          setProfileCheckedUserId(userId);
        }
        if (isOnline === false) return;
        const supabase = getSupabase();
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

        if (error) {
          if (activeUserId.current === userId && !hasCachedProfile) setProfileError(error.message);
          log.warn('Failed to fetch profile', error.message);
          return;
        }
        if (activeUserId.current !== userId) return;
        const deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (data?.timezone && deviceTimezone && data.timezone !== deviceTimezone) {
          const result = await supabase
            .from('profiles')
            .update({ timezone: deviceTimezone })
            .eq('id', userId);
          if (activeUserId.current !== userId) return;
          if (!result.error) data.timezone = deviceTimezone;
        }
        setProfile((data as Profile) ?? null);
        setProfileCheckedUserId(userId);
        if (data) await secureStoreAdapter.setItem(cacheKey, JSON.stringify(data));
      } catch (e: unknown) {
        if (activeUserId.current === userId && !hasCachedProfile)
          setProfileError(e instanceof Error ? e.message : String(e));
        log.error('Error fetching profile', e instanceof Error ? e.message : String(e));
      }
    },
    [isOnline],
  );

  const refreshProfile = useCallback(async () => {
    if (user?.id) {
      await fetchProfile(user.id);
    }
  }, [fetchProfile, user?.id]);

  const isOnlineRef = useRef(isOnline);
  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);
  const fetchProfileRef = useRef(fetchProfile);
  useEffect(() => {
    fetchProfileRef.current = fetchProfile;
  }, [fetchProfile]);
  const handledInitialUrlRef = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const supabase = getSupabase();

    const applySession = (nextSession: Session | null) => {
      if (!mounted) return;
      activeUserId.current = nextSession?.user.id ?? null;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession) setIsGuest(false);
      else setProfile(null);
      setIsLoading(false);
    };

    // Auth callbacks must finish synchronously. Database requests here can deadlock refresh.
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (_event !== 'TOKEN_REFRESHED') invalidateReadCache();
      if (_event === 'INITIAL_SESSION') return; // restoreSession handles expired offline sessions.
      applySession(newSession);
    });

    const restoreSession = async () => {
      try {
        if (isOnlineRef.current === false) {
          applySession(await readOfflineSession(sessionStorage, AUTH_STORAGE_KEY));
          return;
        }
        const { data, error } = await supabase.auth.getSession();
        if (error && isAuthRetryableFetchError(error)) {
          applySession(await readOfflineSession(sessionStorage, AUTH_STORAGE_KEY));
        } else {
          applySession(data.session);
        }
      } catch (error) {
        log.warn('Session restore failed', error instanceof Error ? error.message : String(error));
        if (mounted) setIsLoading(false);
      }
    };
    void restoreSession();

    const completeOAuthUrl = async (url: string | null | undefined) => {
      if (!url || !isOAuthCallbackUrl(url)) return;
      try {
        const params = parseOAuthParams(url);
        if (params.error) {
          log.warn('OAuth callback error', params.error_description || params.error);
          return;
        }
        if (params.code) {
          const { data, error } = await supabase.auth.exchangeCodeForSession(params.code);
          if (error) {
            log.warn('OAuth code exchange failed', error.message);
            return;
          }
          if (data.session) applySession(data.session);
          return;
        }
        if (params.access_token && params.refresh_token) {
          const { data, error } = await supabase.auth.setSession({
            access_token: params.access_token,
            refresh_token: params.refresh_token,
          });
          if (error) {
            log.warn('OAuth setSession failed', error.message);
            return;
          }
          if (data.session) applySession(data.session);
        }
      } catch (e: unknown) {
        log.warn('OAuth callback handling error', e instanceof Error ? e.message : String(e));
      }
    };

    const urlSub =
      Platform.OS !== 'web'
        ? Linking.addEventListener('url', ({ url }) => {
            void completeOAuthUrl(url);
          })
        : null;
    if (Platform.OS !== 'web') {
      void Linking.getInitialURL()
        .then((initialUrl) => {
          if (initialUrl && handledInitialUrlRef.current !== initialUrl) {
            handledInitialUrlRef.current = initialUrl;
            return completeOAuthUrl(initialUrl);
          }
          return undefined;
        })
        .catch(() => {});
    }

    const handleAppState = (state: string) => {
      if (state === 'active') {
        // Checking storage also enforces the inactivity window after a long background period.
        void restoreSession();
        if (activeUserId.current && isOnlineRef.current !== false)
          void fetchProfileRef.current(activeUserId.current);
        if (isOnlineRef.current !== false) supabase.auth.startAutoRefresh();
      } else {
        supabase.auth.stopAutoRefresh();
      }
    };
    const appStateListener =
      Platform.OS === 'web' ? null : AppState.addEventListener('change', handleAppState);
    if (
      Platform.OS !== 'web' &&
      AppState.currentState === 'active' &&
      isOnlineRef.current !== false
    ) {
      supabase.auth.startAutoRefresh();
    }

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
      appStateListener?.remove();
      urlSub?.remove();
      if (Platform.OS !== 'web') supabase.auth.stopAutoRefresh();
    };
  }, []);

  useEffect(() => {
    setProfile(null);
    setProfileCheckedUserId(null);
    if (user?.id) void fetchProfile(user.id);
  }, [fetchProfile, user?.id]);

  const signUpWithPassword = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim();
      if (isDisposableEmail(cleanEmail)) {
        return { error: new Error('DISPOSABLE_EMAIL') };
      }

      try {
        const supabase = getSupabase();
        const redirectTo = getAuthRedirectUrl();
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
        });
        if (error) {
          return { error: formatAuthError(error.message || '') };
        }
        if (data.session?.user?.id) {
          setIsGuest(false);
          await fetchProfile(data.session.user.id);
          return { error: null, needsEmailConfirmation: false };
        }
        return { error: null, needsEmailConfirmation: Boolean(data.user && !data.session) };
      } catch (e: unknown) {
        return { error: e instanceof Error ? e : new Error(String(e)) };
      }
    },
    [fetchProfile],
  );

  const verifySignupEmailCode = useCallback(
    async (email: string, code: string) => {
      try {
        const supabase = getSupabase();
        const { data, error } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: code.trim(),
          type: 'signup',
        });
        if (error) {
          return { error: formatAuthError(error.message || '') };
        }
        const verifiedUserId = data.session?.user?.id ?? data.user?.id;
        if (verifiedUserId) {
          setIsGuest(false);
          await fetchProfile(verifiedUserId);
        }
        return { error: null };
      } catch (e: unknown) {
        return { error: e instanceof Error ? e : new Error(String(e)) };
      }
    },
    [fetchProfile],
  );

  const resendSignupEmailCode = useCallback(async (email: string) => {
    try {
      const supabase = getSupabase();
      const redirectTo = getAuthRedirectUrl();
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
      });
      if (error) {
        return { error: formatAuthError(error.message || '') };
      }
      return { error: null };
    } catch (e: unknown) {
      return { error: e instanceof Error ? e : new Error(String(e)) };
    }
  }, []);

  const signInWithPassword = useCallback(
    async (email: string, password: string) => {
      try {
        const supabase = getSupabase();
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          return { error: formatAuthError(error.message || '') };
        }
        if (data.user?.id) {
          setIsGuest(false);
          await fetchProfile(data.user.id);
        }
        return { error: null };
      } catch (e: unknown) {
        return { error: e instanceof Error ? e : new Error(String(e)) };
      }
    },
    [fetchProfile],
  );

  const resetPassword = useCallback(async (email: string) => {
    try {
      const supabase = getSupabase();
      const redirectTo = getAuthRedirectUrl();
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        redirectTo ? { redirectTo } : undefined,
      );
      if (error) {
        return { error: formatAuthError(error.message || '') };
      }
      return { error: null };
    } catch (e: unknown) {
      return { error: e instanceof Error ? e : new Error(String(e)) };
    }
  }, []);

  const verifyPasswordResetCode = useCallback(
    async (email: string, code: string, newPassword: string) => {
      try {
        const supabase = getSupabase();
        const { data, error } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: code.trim(),
          type: 'recovery',
        });
        if (error) {
          return { error: formatAuthError(error.message || '') };
        }
        const { error: updateErr } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (updateErr) {
          return { error: formatAuthError(updateErr.message || '') };
        }
        const recoveredUserId = data.session?.user?.id ?? data.user?.id;
        if (recoveredUserId) {
          setIsGuest(false);
          await fetchProfile(recoveredUserId);
        }
        return { error: null };
      } catch (e: unknown) {
        return { error: e instanceof Error ? e : new Error(String(e)) };
      }
    },
    [fetchProfile],
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      const supabase = getSupabase();
      const redirectTo = getAuthRedirectUrl();
      if (Platform.OS !== 'web') {
        try {
          const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
          if (env.googleWebClientId) {
            GoogleSignin.configure({
              webClientId: env.googleWebClientId,
              iosClientId: Platform.OS === 'ios' ? env.googleIosClientId : undefined,
            });
            if (Platform.OS === 'android') {
              await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
            }
            const response = await GoogleSignin.signIn();
            if (response.type === 'cancelled') {
              return { error: new Error('GOOGLE_SIGN_IN_CANCELLED') };
            }
            const idToken = response.data.idToken;
            if (!idToken) {
              return { error: new Error('GOOGLE_ID_TOKEN_MISSING') };
            }
            const { data, error } = await supabase.auth.signInWithIdToken({
              provider: 'google',
              token: idToken,
            });
            if (error) return { error: new Error(error.message) };
            if (data.session?.user) {
              activeUserId.current = data.session.user.id;
              setSession(data.session);
              setUser(data.session.user);
              setIsGuest(false);
              await fetchProfile(data.session.user.id);
            }
            return { error: null };
          }
        } catch (nativeErr: unknown) {
          const msg = nativeErr instanceof Error ? nativeErr.message : String(nativeErr);
          const code =
            nativeErr && typeof nativeErr === 'object' && 'code' in nativeErr
              ? String((nativeErr as { code?: unknown }).code)
              : '';
          if (code === 'SIGN_IN_CANCELLED' || code === '12501') {
            return { error: new Error('GOOGLE_SIGN_IN_CANCELLED') };
          }
          log.warn('native Google sign-in unavailable, falling back to browser OAuth', code || msg);
        }

        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo,
            skipBrowserRedirect: true,
          },
        });
        if (error) return { error: new Error(error.message) };
        if (!data?.url) return { error: new Error('GOOGLE_OAUTH_URL_MISSING') };
        await Linking.openURL(data.url);
        return { error: null };
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
        },
      });
      return { error: error ? new Error(error.message) : null };
    } catch (e: unknown) {
      return { error: e instanceof Error ? e : new Error(String(e)) };
    }
  }, [fetchProfile]);

  const signInWithApple = useCallback(async () => {
    try {
      const supabase = getSupabase();
      const redirectTo = getAuthRedirectUrl();
      if (Platform.OS !== 'web') {
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'apple',
          options: {
            redirectTo,
            skipBrowserRedirect: true,
          },
        });
        if (error) return { error: new Error(error.message) };
        if (!data?.url) return { error: new Error('APPLE_OAUTH_URL_MISSING') };
        await Linking.openURL(data.url);
        return { error: null };
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'apple',
        options: {
          redirectTo,
        },
      });
      return { error: error ? new Error(error.message) : null };
    } catch (e: unknown) {
      return { error: e instanceof Error ? e : new Error(String(e)) };
    }
  }, []);

  const continueAsGuest = useCallback(() => {
    setIsGuest(true);
  }, []);

  const signOut = useCallback(async () => {
    const signingOutUserId = activeUserId.current;
    try {
      if (Platform.OS !== 'web') {
        const { unregisterPushDevice } = await import('@/services/deviceService');
        await unregisterPushDevice().catch(() => {});
      }
    } catch {
      // Ignore push cleanup error on offline sign-out
    }
    try {
      const { logOutPurchases } = await import('@/services/subscriptionService');
      await logOutPurchases().catch(() => {});
    } catch {
      // Ignore RevenueCat cleanup error
    }
    try {
      const { clearNotificationSettingsCache } =
        await import('@/services/notificationSettingsService');
      clearNotificationSettingsCache();
    } catch {
      // Ignore cache cleanup error
    }
    try {
      if (Platform.OS !== 'web') {
        const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
        await GoogleSignin.signOut().catch(() => {});
      }
    } catch {
      // Ignore if native module is unavailable
    }
    try {
      const supabase = getSupabase();
      const { error } = await supabase.auth.signOut();
      if (error) await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    } catch (e) {
      log.warn('signOut error', String(e));
      try {
        await getSupabase()
          .auth.signOut({ scope: 'local' })
          .catch(() => {});
      } catch {
        // Ignore
      }
    } finally {
      invalidateReadCache();
      if (signingOutUserId) {
        await secureStoreAdapter
          .removeItem(`calipartner.profile.${signingOutUserId}`)
          .catch(() => {});
      }
      activeUserId.current = null;
      setSession(null);
      setUser(null);
      setProfile(null);
      setIsGuest(false);
    }
  }, []);

  const deleteAccount = useCallback(async () => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.functions.invoke('delete-account', {
        method: 'POST',
      });
      if (error) {
        return { error: new Error(error.message) };
      }
      if (data && data.success === false) {
        return { error: new Error(data.error || 'Failed to delete account') };
      }

      // Wipe all on-device SQLite database records and caches (H21 fix)
      if (user?.id) await secureStoreAdapter.removeItem(`calipartner.profile.${user.id}`);
      try {
        const { clearAllLocalData } = await import('@/db');
        await clearAllLocalData();
      } catch (dbErr) {
        log.warn('clearAllLocalData error during deletion:', String(dbErr));
      }

      await signOut();
      return { error: null };
    } catch (e: unknown) {
      return { error: e instanceof Error ? e : new Error(String(e)) };
    }
  }, [signOut, user?.id]);

  const createProfile = useCallback(
    async (input: CreateProfileInput) => {
      if (!user?.id) {
        return { error: new Error('User not authenticated') };
      }

      try {
        const supabase = getSupabase();
        const profileRow = {
          id: user.id,
          username: input.username,
          nickname: input.nickname,
          avatar_url: input.avatar_url ?? null,
          date_of_birth: input.date_of_birth,
          sex: input.sex,
          height_cm: input.height_cm,
          units: input.units ?? 'metric',
          timezone: input.timezone ?? 'UTC',
          country: input.country ?? null,
          place: input.place?.trim() || null,
          discoverable: input.discoverable ?? true,
        };

        const { error } = await supabase.from('profiles').upsert(profileRow);
        if (error) {
          return { error: new Error(error.message) };
        }

        // Migrate local guest data if any
        try {
          const db = await getDb();
          const migrationResult = await migrateGuestData(db, user.id);
          log.info(
            'Guest migration completed',
            `migrated ${migrationResult.migratedCount} entries`,
          );
        } catch (migErr) {
          log.warn('Guest migration non-fatal warning', String(migErr));
        }

        await fetchProfile(user.id);
        return { error: null };
      } catch (e: unknown) {
        return { error: e instanceof Error ? e : new Error(String(e)) };
      }
    },
    [fetchProfile, user?.id],
  );

  const updateProfile = useCallback(
    async (input: UpdateProfileInput) => {
      if (!user?.id) {
        return { error: new Error('User not authenticated') };
      }

      try {
        const supabase = getSupabase();
        const { error } = await supabase.from('profiles').update(input).eq('id', user.id);

        if (error) {
          log.warn('updateProfile error:', error.message);
          return { error: new Error(error.message) };
        }

        if (activeUserId.current === user.id)
          setProfile((prev) => (prev?.id === user.id ? { ...prev, ...input } : prev));
        await fetchProfile(user.id);
        return { error: null };
      } catch (e: unknown) {
        return { error: e instanceof Error ? e : new Error(String(e)) };
      }
    },
    [fetchProfile, user?.id],
  );

  const changeUsername = useCallback(
    async (newUsername: string) => {
      if (!user?.id) {
        return { error: new Error('User not authenticated') };
      }

      try {
        const supabase = getSupabase();
        const { error } = await supabase
          .from('profiles')
          .update({ username: newUsername })
          .eq('id', user.id);

        if (error) {
          return { error: new Error(error.message) };
        }

        await fetchProfile(user.id);
        return { error: null };
      } catch (e: unknown) {
        return { error: e instanceof Error ? e : new Error(String(e)) };
      }
    },
    [fetchProfile, user?.id],
  );

  const updateEmail = useCallback(async (newEmail: string) => {
    try {
      const supabase = getSupabase();
      const { error } = await supabase.auth.updateUser({ email: newEmail.trim() });
      if (error) return { error: formatAuthError(error.message) };
      return { error: null };
    } catch (e: unknown) {
      return { error: e instanceof Error ? e : new Error(String(e)) };
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    try {
      const supabase = getSupabase();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { error: formatAuthError(error.message) };
      return { error: null };
    } catch (e: unknown) {
      return { error: e instanceof Error ? e : new Error(String(e)) };
    }
  }, []);

  const needsProfileSetup = Boolean(
    user && !profile && profileCheckedUserId === user.id && !isLoading,
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        isLoading,
        isGuest,
        needsProfileSetup,
        profileError,
        signUpWithPassword,
        verifySignupEmailCode,
        resendSignupEmailCode,
        signInWithPassword,
        resetPassword,
        verifyPasswordResetCode,
        signInWithGoogle,
        signInWithApple,
        continueAsGuest,
        signOut,
        deleteAccount,
        createProfile,
        updateProfile,
        changeUsername,
        updateEmail,
        updatePassword,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
