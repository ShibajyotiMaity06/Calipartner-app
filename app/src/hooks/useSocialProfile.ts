import { useEffect, useRef, useState } from 'react';
import type { SocialProfile, SocialProfileDraft } from '@calipartner/core';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { getSupabase } from '@/lib/supabase';
import { loadSocialProfile, saveSocialProfile } from '@/services/socialProfileService';
export function useSocialProfile() {
  const { user } = useAuth();
  const id = user?.id;
  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    if (!id) {
      setLoading(false);
      setProfile(null);
      return;
    }
    setLoading(true);
    void getDb()
      .then((db) => loadSocialProfile(db, getSupabase(), id, id, true))
      .then(({ data }) => {
        if (active) setProfile(data.id === id ? data : null);
      })
      .catch(() => {
        if (active) setProfile(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, attempt]);
  const save = async (draft: SocialProfileDraft) => {
    if (!id || profile?.id !== id || pending.current) return false;
    pending.current = true;
    setBusy(true);
    try {
      await saveSocialProfile(await getDb(), id, profile, draft);
      return true;
    } catch {
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return {
    ownProfile: profile?.id === id ? profile : null,
    signedIn: !!id,
    loading,
    busy,
    save,
    refresh: () => setAttempt((n) => n + 1),
  };
}
