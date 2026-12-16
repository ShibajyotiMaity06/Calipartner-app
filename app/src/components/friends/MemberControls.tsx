import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Sheet, Text, space } from '@calipartner/ui';
import type { FriendAction, SocialProfile } from '@calipartner/core';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';
import { getSupabase } from '@/lib/supabase';
import {
  blockSocialProfile,
  loadSocialProfile,
  respondFriendRequest,
  sendFriendRequest,
} from '@/services/friendsService';
import { generateClientUuid } from '@/services/foodService';
import { invalidateRequestInboxes } from '@/services/requestInboxEvents';
import { PlanTextField } from '@/components/onboarding/PlanPrimitives';
import { FriendActions } from './FriendActions';
import { FriendProgress } from './FriendProgress';

interface MemberProps {
  id: string;
  name: string;
  profile?: SocialProfile;
  limitReached?: boolean;
  onUpgrade?: () => void;
  onBlocked: () => void;
  onRemoved?: () => void;
  onRemoveMember?: () => Promise<void>;
  children?: React.ReactNode;
}

export function MemberControls(props: MemberProps) {
  const { user } = useAuth();
  if (!user || user.id === props.id || props.profile?.relationship === 'self') return null;
  return <MemberView key={user.id + ':' + props.id} {...props} owner={user.id} />;
}

function MemberView({
  owner,
  id,
  name,
  profile,
  limitReached,
  onUpgrade,
  onBlocked,
  onRemoved,
  onRemoveMember,
  children,
}: MemberProps & { owner: string }) {
  const [person, setPerson] = useState(profile);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'private'>(
    profile ? 'ready' : 'loading',
  );
  const [retry, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<'closed' | 'open' | 'sent'>('closed');

  useEffect(() => {
    let current = true;
    if (profile && !retry) {
      setPerson(profile);
      setStatus('ready');
      return;
    }
    setStatus('loading');
    setPerson(undefined);
    void (async () => {
      try {
        const result = await loadSocialProfile(await getDb(), getSupabase(), owner, id, true);
        if (!current) return;
        if (result.data?.id !== id) throw Error();
        setPerson(result.data);
        setStatus('ready');
      } catch (cause) {
        if (current) setStatus(String(cause).includes('PROFILE_UNAVAILABLE') ? 'private' : 'error');
      }
    })();
    return () => {
      current = false;
    };
  }, [owner, id, profile, retry]);

  const perform = async (action: FriendAction | 'send' | 'block') => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const db = await getDb();
      if (action === 'block') await blockSocialProfile(db, owner, id);
      else if (action === 'send') await sendFriendRequest(db, owner, id);
      else if (person?.request_id) await respondFriendRequest(db, owner, person.request_id, action);
      else throw Error();
      invalidateRequestInboxes();
      if (action !== 'block') reload((n) => n + 1);
      return true;
    } catch (cause) {
      setError(
        t(
          String(cause).includes('FRIEND_WEEKLY_LIMIT')
            ? 'friends.weeklyLimit'
            : 'friends.actionUnconfirmed',
        ),
      );
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const connection = person?.relationship;
  return (
    <>
      <FriendActions
        person={person ?? { id, nickname: name, relationship: 'none', request_id: null }}
        busy={busy}
        onReport={() => setReport('open')}
        onConfirm={perform}
        onResolved={(action) => (action === 'block' ? onBlocked() : onRemoved?.())}
        onRemoveMember={onRemoveMember}
      />
      {report === 'open' && (
        <ProfileReport
          owner={owner}
          target={id}
          name={name}
          onClose={(sent) => setReport(sent ? 'sent' : 'closed')}
        />
      )}
      {report === 'sent' && (
        <Text accessibilityLiveRegion="polite">{t('friendSharing.reported')}</Text>
      )}
      {error ? (
        <Text color="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {status === 'loading' && <Text>{t('common.loading')}</Text>}
      {status === 'error' && (
        <>
          <Text accessibilityRole="alert">{t('friends.genericError')}</Text>
          <Button
            variant="secondary"
            label={t('common.retry')}
            onPress={() => reload((n) => n + 1)}
            testID="member-retry"
          />
        </>
      )}
      {status === 'private' && <Text variant="bodyS">{t('friends.unavailable')}</Text>}
      {connection === 'none' &&
        (limitReached && onUpgrade ? (
          <>
            <Text>{t('friends.weeklyLimit')}</Text>
            <Button
              label={t('friends.upgrade')}
              onPress={onUpgrade}
              testID="upgrade-friend-limit"
            />
          </>
        ) : (
          <Button
            variant="secondary"
            label={t('friends.send')}
            disabled={busy}
            onPress={() => void perform('send')}
            testID="send-friend-request"
          />
        ))}
      {connection === 'incoming' && (
        <>
          <Button
            variant="secondary"
            label={t('friends.accept')}
            disabled={busy}
            onPress={() => void perform('accept')}
            testID="accept-friend-request"
          />
          <Button
            variant="tertiary"
            label={t('friends.decline')}
            disabled={busy}
            onPress={() => void perform('decline')}
            testID="decline-friend-request"
          />
        </>
      )}
      {connection === 'outgoing' && (
        <>
          <Text>{t('friends.pending')}</Text>
          <Button
            variant="cancel"
            label={t('friends.cancel')}
            disabled={busy}
            onPress={() => void perform('cancel')}
            testID="cancel-friend-request"
          />
        </>
      )}
      {person && connection !== 'friends' && (
        <Text variant="bodyS">{t('friendSharing.noFriend')}</Text>
      )}
      {connection === 'friends' ? (
        <FriendProgress friend={id} name={name}>
          {children}
        </FriendProgress>
      ) : (
        children
      )}
    </>
  );
}

export function MemberSheet({ onClose, ...props }: MemberProps & { onClose: () => void }) {
  useBrowserModalBack(true, onClose);
  return (
    <Sheet
      visible
      snapPoint="tall"
      onClose={onClose}
      accessibilityLabel={t('friendSharing.options', { name: props.name })}
      testID="member-options"
    >
      <View
        style={{
          flexDirection: 'row',
          paddingHorizontal: space[4],
          alignItems: 'center',
          gap: space[2],
        }}
      >
        <Text variant="title1" accessibilityRole="header" style={{ flex: 1 }}>
          {props.name}
        </Text>
        <Button
          variant="tertiary"
          fullWidth={false}
          label={t('friends.close')}
          onPress={onClose}
          testID="close-member-options"
        />
      </View>
      <ScrollView
        contentContainerStyle={{ padding: space[4], gap: space[3] }}
        keyboardShouldPersistTaps="handled"
      >
        <MemberControls {...props} />
      </ScrollView>
    </Sheet>
  );
}

function ProfileReport({
  owner,
  target,
  name,
  onClose,
}: {
  owner: string;
  target: string;
  name: string;
  onClose: (sent: boolean) => void;
}) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [state, setState] = useState<'ready' | 'saving' | 'failed'>('ready');
  const pending = useRef(false);
  const reportId = useRef<string | null>(null);
  const close = () => {
    if (!pending.current) onClose(false);
  };
  useBrowserModalBack(true, close);
  const submit = async () => {
    if (pending.current || !reason.trim()) return;
    pending.current = true;
    setState('saving');
    try {
      const id = (reportId.current ??= generateClientUuid());
      const { data, error } = await getSupabase().rpc('report_social_profile', {
        p_actor_id: owner,
        p_target_id: target,
        p_report_id: id,
        p_reason: reason.trim(),
        p_details: details.trim() || null,
      });
      if (error || data?.report_id !== id || data.status !== 'reported') throw Error();
      onClose(true);
    } catch {
      setState('failed');
    } finally {
      pending.current = false;
    }
  };
  return (
    <Sheet
      visible
      snapPoint="tall"
      onClose={close}
      accessibilityLabel={t('friendSharing.reportNamed', { name })}
      testID="member-report"
    >
      <ScrollView
        contentContainerStyle={{ padding: space[4], gap: space[3] }}
        keyboardShouldPersistTaps="handled"
      >
        <Text variant="title2" accessibilityRole="header">
          {t('friendSharing.reportNamed', { name })}
        </Text>
        <PlanTextField
          label={t('rooms.reportModal.reasonLabel')}
          value={reason}
          onChangeText={setReason}
          maxLength={100}
          editable={state === 'ready'}
          testID="social-report-reason"
        />
        <PlanTextField
          label={t('rooms.reportModal.detailsLabel')}
          value={details}
          onChangeText={setDetails}
          multiline
          maxLength={2000}
          editable={state === 'ready'}
          testID="social-report-details"
        />
        {state === 'failed' && (
          <Text color="danger" accessibilityRole="alert">
            {t('friends.actionUnconfirmed')}
          </Text>
        )}
        <Button
          label={t(
            state === 'failed'
              ? 'common.retry'
              : state === 'saving'
                ? 'common.saving'
                : 'friends.report',
          )}
          disabled={!reason.trim() || state === 'saving'}
          onPress={() => void submit()}
          testID="submit-social-report"
        />
        <Button
          variant="secondary"
          label={t('common.cancel')}
          disabled={state === 'saving'}
          onPress={close}
          testID="close-social-report"
        />
      </ScrollView>
    </Sheet>
  );
}
