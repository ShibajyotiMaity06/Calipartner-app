import React, { useState, useRef, useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Sheet, Text, space } from '@calipartner/ui';
import {
  AvatarRing,
  Text as Label,
  colors,
  space as gap,
  radius,
  borders,
  layout,
  FlagIcon,
  LockIcon,
  TrashIcon,
  ChatBubbleIcon,
  IconButton,
  CloseIcon,
} from '@calipartner/ui/v1';
import { useRouter } from 'expo-router';
import type { SocialProfile } from '@calipartner/core';
import { useAuth } from '@/contexts/AuthContext';
import { getDb } from '@/db';
import { getSupabase } from '@/lib/supabase';
import { closeBrowserModalsThen, useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';
import { invalidateRequestInboxes } from '@/services/requestInboxEvents';
import { generateClientUuid } from '@/services/foodService';
import { blockSocialProfile, loadSocialProfile } from '@/services/socialProfileService';
import { getOrCreateDirectThread } from '@/services/directMessageService';
import { PlanTextField } from '@/components/onboarding/PlanPrimitives';

interface MemberProps {
  id: string;
  name: string;
  onBlocked: () => void;
  onRemoveMember?: () => Promise<void>;
  children?: React.ReactNode;
}
export function MemberControls(props: MemberProps) {
  const { user } = useAuth();
  if (!user || user.id === props.id) return null;
  return <Actions key={user.id + props.id} {...props} owner={user.id} />;
}
function Actions({
  id,
  owner,
  name,
  onBlocked,
  onRemoveMember,
  children,
}: MemberProps & { owner: string }) {
  const [confirm, setConfirm] = useState<'block' | 'remove' | null>(null);
  const [report, setReport] = useState<'closed' | 'open' | 'sent'>('closed');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [failed, setFailed] = useState(false);
  const perform = async () => {
    if (!confirm || pending.current) return;
    setBusy(true);
    pending.current = true;
    setFailed(false);
    try {
      if (confirm === 'block') {
        await blockSocialProfile(await getDb(), owner, id);
        invalidateRequestInboxes();
        onBlocked();
      } else if (onRemoveMember) {
        await onRemoveMember();
      }
      setConfirm(null);
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const actions = [
    {
      key: 'report',
      title: t('member.report'),
      label: t('member.reportNamed', { name }),
      icon: FlagIcon,
      press: () => {
        setConfirm(null);
        setReport('open');
      },
    },
    {
      key: 'block',
      title: t('people.block'),
      label: t('people.blockNamed', { name }),
      icon: LockIcon,
      press: () => setConfirm('block' as const),
    },
    ...(onRemoveMember
      ? [
          {
            key: 'remove',
            title: t('people.remove'),
            label: t('member.removeSquadNamed', { name }),
            icon: TrashIcon,
            press: () => setConfirm('remove' as const),
          },
        ]
      : []),
  ];
  return (
    <>
      <View style={styles.actions}>
        {actions.map(({ key, title, label, icon: Icon, press }) => (
          <Pressable
            key={key}
            style={({ pressed }) => [styles.action, pressed && styles.press]}
            accessibilityRole="button"
            disabled={busy}
            accessibilityLabel={label}
            onPress={() => {
              setFailed(false);
              press();
            }}
            testID={'member-' + key}
          >
            <Icon color={colors.textMid} size={gap.xl} />
            <Label variant="meta" color="textHi">
              {title}
            </Label>
          </Pressable>
        ))}
      </View>
      {confirm && (
        <View style={styles.panel} testID="member-confirmation">
          <Label variant="rowTitle" color="textHi">
            {t(confirm === 'block' ? 'people.blockConfirm' : 'member.removeSquadConfirm', { name })}
          </Label>
          <Label variant="meta" color="textMid">
            {t(confirm === 'block' ? 'people.blockNote' : 'member.removeSquadNote')}
          </Label>
          {failed && (
            <Label variant="meta" color="danger" accessibilityRole="alert">
              {t('people.actionUnconfirmed')}
            </Label>
          )}
          <Button
            variant="destructive"
            label={t(confirm === 'block' ? 'people.block' : 'member.removeSquad')}
            disabled={busy}
            onPress={() => void perform()}
            testID="member-confirm"
          />
          <Button
            label={t('common.cancel')}
            variant="cancel"
            disabled={busy}
            onPress={() => setConfirm(null)}
            testID="member-cancel"
          />
        </View>
      )}
      {report === 'open' && (
        <ProfileReport
          owner={owner}
          target={id}
          name={name}
          onClose={(sent) => setReport(sent ? 'sent' : 'closed')}
        />
      )}
      {report === 'sent' && (
        <Label variant="meta" accessibilityLiveRegion="polite">
          {t('member.reported')}
        </Label>
      )}
      {children}
    </>
  );
}

export function MemberSheet({
  onClose,
  canMessage = false,
  ...props
}: MemberProps & { onClose: () => void; canMessage?: boolean }) {
  const { user } = useAuth();
  useBrowserModalBack(true, onClose);
  if (!user || props.id === user.id) return null;
  return (
    <ProfileSheet
      key={user.id + props.id}
      owner={user.id}
      {...props}
      canMessage={canMessage}
      onClose={onClose}
    />
  );
}
function ProfileSheet({
  onClose,
  owner,
  canMessage,
  ...props
}: MemberProps & { owner: string; canMessage: boolean; onClose: () => void }) {
  const router = useRouter();
  const [person, setPerson] = useState<SocialProfile>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'private' | 'error'>('loading');
  const [retry, reload] = useState(0);
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setStatus('loading');
    void getDb()
      .then((db) => loadSocialProfile(db, getSupabase(), owner, props.id, true))
      .then(({ data }) => {
        if (!current) return;
        if (data?.id !== props.id) throw Error('PROFILE_UNAVAILABLE');
        setPerson(data);
        setStatus('ready');
      })
      .catch((cause) => {
        if (current) setStatus(String(cause).includes('PROFILE_UNAVAILABLE') ? 'private' : 'error');
      });
    return () => {
      current = false;
    };
  }, [owner, props.id, retry]);
  const start = async () => {
    if (opening) return;
    setOpening(true);
    setFailed(false);
    try {
      const id = await getOrCreateDirectThread(props.id, 'partner_finder');
      onClose();
      closeBrowserModalsThen(() => router.push(`/messages/${id}` as never));
    } catch {
      setFailed(true);
    } finally {
      setOpening(false);
    }
  };
  const name = person?.nickname || props.name;
  return (
    <Sheet
      visible
      snapPoint="tall"
      onClose={onClose}
      accessibilityLabel={t('member.options', { name })}
      testID="member-options"
    >
      <View style={styles.header}>
        <AvatarRing
          progress={0}
          initial={name.slice(0, 1).toUpperCase()}
          size={layout.minTouchTarget + gap.lg}
        />
        <View style={styles.flex}>
          <Label variant="titleS" color="textHi" accessibilityRole="header">
            {name}
          </Label>
          {person?.username && (
            <Label variant="meta" color="textMid">
              @{person.username}
            </Label>
          )}
        </View>
        <IconButton
          icon={<CloseIcon color={colors.textHi} />}
          accessibilityLabel={t('people.close')}
          onPress={onClose}
          testID="close-member-options"
        />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {status === 'loading' && <Label variant="meta">{t('common.loading')}</Label>}
        {status === 'error' && (
          <>
            <Label variant="meta" accessibilityRole="alert">
              {t('common.errorBody')}
            </Label>
            <Button
              variant="secondary"
              label={t('common.retry')}
              onPress={() => reload((n) => n + 1)}
              testID="member-retry"
            />
          </>
        )}
        {(status === 'private' || person) && (
          <View style={styles.panel}>
            <Label variant="body" color="textMid">
              {person?.is_public ? person.bio || t('people.noBio') : t('people.privateProfile')}
            </Label>
            {person?.is_public && person.training_style ? (
              <Label variant="meta" color="textHi">
                {person.training_style}
              </Label>
            ) : null}
          </View>
        )}
        {canMessage && (
          <Pressable
            testID="member-message"
            accessibilityRole="button"
            onPress={() => void start()}
            disabled={opening}
            style={styles.message}
          >
            <ChatBubbleIcon color={colors.onBrand} size={gap.xl} />
            <Label variant="label" color="onBrand">
              {t(opening ? 'common.loading' : 'people.message')}
            </Label>
          </Pressable>
        )}
        {failed && (
          <Label variant="meta" color="danger" accessibilityRole="alert">
            {t('messagesV1.openFailed')}
          </Label>
        )}
        <MemberControls {...props} />
      </ScrollView>
    </Sheet>
  );
}
const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: layout.screenPaddingX, gap: gap.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: gap.md,
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: gap.sm,
  },
  actions: { flexDirection: 'row', gap: gap.sm },
  action: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: layout.minTouchTarget,
    padding: gap.sm,
    gap: gap.xs,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderRadius: radius.control,
    borderColor: colors.hairline,
  },
  press: { backgroundColor: colors.s3 },
  panel: {
    padding: gap.md,
    gap: gap.sm,
    borderWidth: borders.width,
    borderRadius: radius.control,
    borderColor: colors.hairline,
    backgroundColor: colors.s1,
  },
  message: {
    minHeight: layout.minTouchTarget,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: gap.sm,
  },
});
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
      accessibilityLabel={t('member.reportNamed', { name })}
      testID="member-report-form"
    >
      <ScrollView
        contentContainerStyle={{ padding: space[4], gap: space[3] }}
        keyboardShouldPersistTaps="handled"
      >
        <Text variant="title2" accessibilityRole="header">
          {t('member.reportNamed', { name })}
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
            {t('people.actionUnconfirmed')}
          </Text>
        )}
        <Button
          label={t(
            state === 'failed'
              ? 'common.retry'
              : state === 'saving'
                ? 'common.saving'
                : 'people.report',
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
