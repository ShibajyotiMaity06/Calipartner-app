import React, { useRef, useState, useEffect } from 'react';
import { Button, Text } from '@calipartner/ui';
import { progressReel } from '@calipartner/core';
import { getLocale, t } from '@/i18n';
import type { ProgressPhoto } from '@/services/progressPhotoService';
import { getSupabase } from '@/lib/supabase';

export function ReelExport({
  photos,
  owner,
  disabled,
}: {
  photos: ProgressPhoto[];
  owner: string;
  disabled: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const alive = useRef(true);
  const working = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const verify = async () => {
    const session = await getSupabase().auth.getSession();
    if (!alive.current || session.data.session?.user.id !== owner) throw Error('ACCOUNT_CHANGED');
  };
  const run = async () => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(false);
    try {
      await verify();
      const { exportReel } = await import('@/services/exportReel');
      await exportReel(
        progressReel(photos, owner, getLocale()),
        verify,
        t('progressExtras.reelTitle'),
      );
    } catch {
      if (alive.current) setError(true);
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  };
  if (!photos.length) return null;
  return (
    <>
      {error && <Text accessibilityRole="alert">{t('progressExtras.reelError')}</Text>}
      <Button
        variant="secondary"
        label={
          busy
            ? t('progressExtras.exporting')
            : t(photos.length === 1 ? 'progressExtras.exportOne' : 'progressExtras.exportReel', {
                count: photos.length,
              })
        }
        disabled={disabled || busy}
        onPress={() => void run()}
        testID="export-progress-reel"
      />
    </>
  );
}
