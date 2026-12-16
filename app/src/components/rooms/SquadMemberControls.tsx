import React from 'react';
import { Card, Text, space } from '@calipartner/ui';
import type { RankedSquadMember } from '@calipartner/core';
import { MemberControls } from '@/components/friends/MemberControls';
import { useAuth } from '@/contexts/AuthContext';
import { t } from '@/i18n';
import { SquadVisibilityControls } from './SquadVisibilityModal';

export function SquadMemberControls({
  roomId,
  person,
  onBlocked,
  onRemoveMember,
}: {
  roomId: string;
  person: RankedSquadMember;
  onBlocked: () => void;
  onRemoveMember?: () => Promise<void>;
}) {
  const { user } = useAuth();
  if (!user) return null;
  const squad = (
    <Card style={{ gap: space[3] }} testID="member-squad-sharing">
      <Text variant="heading" accessibilityRole="header">
        {t('friendSharing.squad')}
      </Text>
      <Text variant="bodyS">{t('friendSharing.squadInfo')}</Text>
      <SquadVisibilityControls key={user.id + ':' + roomId} roomId={roomId} />
    </Card>
  );
  if (person.is_self || person.user_id === user.id) return squad;
  return (
    <MemberControls
      id={person.user_id}
      name={person.nickname || person.username}
      onBlocked={onBlocked}
      onRemoveMember={onRemoveMember}
    >
      {squad}
    </MemberControls>
  );
}
