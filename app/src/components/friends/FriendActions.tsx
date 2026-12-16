import React, { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Sheet, Text, space } from '@calipartner/ui';
import type { SocialProfile } from '@calipartner/core';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';

export type FriendManagementAction = 'remove' | 'block';
export function FriendActions({
  person,
  busy,
  onConfirm,
  onResolved,
  onReport,
  onRemoveMember,
}: {
  person: Pick<SocialProfile, 'id' | 'nickname' | 'relationship' | 'request_id'>;
  onReport?: () => void;
  onRemoveMember?: () => Promise<void>;
  busy: boolean;
  onConfirm: (action: FriendManagementAction) => Promise<boolean>;
  onResolved: (action: FriendManagementAction) => void;
}) {
  const [action, setAction] = useState<FriendManagementAction | 'squad' | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const savingRef = useRef(false);
  const close = () => {
    if (!savingRef.current) setAction(null);
  };
  useBrowserModalBack(action !== null, close);
  const confirm = async () => {
    if (!action || busy || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setFailed(false);
    try {
      if (action === 'squad' && onRemoveMember) {
        await onRemoveMember();
        setAction(null);
      } else if (action !== 'squad' && (await onConfirm(action))) {
        setAction(null);
        onResolved(action);
      } else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const labels = {
    remove: t('friends.remove'),
    block: t(person.relationship === 'friends' ? 'friends.blockFriend' : 'friends.block'),
    squad: t('friendSharing.removeSquad'),
  };
  const actions: (FriendManagementAction | 'squad')[] = ['block'];
  if (person.relationship === 'friends') actions.unshift('remove');
  if (onRemoveMember) actions.push('squad');
  return (
    <>
      <View style={{ width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {onReport && (
          <Button
            variant="secondary"
            size="sm"
            fullWidth={false}
            label={t('friendSharing.report')}
            accessibilityLabel={t('friendSharing.reportNamed', { name: person.nickname })}
            onPress={onReport}
            disabled={busy || saving}
            testID="report-social-profile"
          />
        )}
        {actions.map((kind) => (
          <Button
            key={kind}
            variant="secondary"
            size="sm"
            fullWidth={false}
            style={{ flexGrow: 1, maxWidth: '100%' }}
            label={labels[kind]}
            accessibilityLabel={t(
              kind === 'squad'
                ? 'friendSharing.removeSquadNamed'
                : kind === 'remove'
                  ? 'friends.removeNamed'
                  : 'friends.blockNamed',
              { name: person.nickname },
            )}
            disabled={busy || saving || (kind === 'remove' && !person.request_id)}
            onPress={() => {
              setFailed(false);
              setAction(kind);
            }}
            testID={`${kind}-friend-${person.id}`}
          />
        ))}
      </View>
      {action && (
        <Sheet
          visible
          onClose={close}
          accessibilityLabel={labels[action]}
          testID="friend-action-confirmation"
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: space[4], gap: space[4] }}
          >
            <Text variant="title2" accessibilityRole="header">
              {t(
                action === 'squad'
                  ? 'friendSharing.removeSquadConfirm'
                  : action === 'remove'
                    ? 'friends.removeConfirm'
                    : 'friends.blockConfirm',
                {
                  name: person.nickname,
                },
              )}
            </Text>
            <Text>
              {t(
                action === 'squad'
                  ? 'friendSharing.removeSquadNote'
                  : action === 'remove'
                    ? 'friends.removeNote'
                    : 'friends.blockNote',
              )}
            </Text>
            {failed && (
              <Text color="danger" accessibilityRole="alert" testID="friend-action-error">
                {t('friends.actionUnconfirmed')}
              </Text>
            )}
            <Button
              variant="destructive"
              label={saving ? t('friends.savingAction') : labels[action]}
              disabled={saving || busy}
              onPress={confirm}
              testID="confirm-friend-action"
            />
            <Button
              variant="cancel"
              label={t('common.cancel')}
              disabled={saving}
              onPress={close}
              testID="cancel-friend-action"
            />
          </ScrollView>
        </Sheet>
      )}
    </>
  );
}
