import React from 'react';
import { Card, Text, space, colors, LockIcon } from '@calipartner/ui/v1';
import { View } from 'react-native';
import type { RankedSquadMember } from '@calipartner/core';
import { MemberControls } from '@/components/people/MemberControls';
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
    <Card style={{ gap: space.sm }} testID="member-squad-sharing">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <LockIcon color={colors.textMid} size={space.lg} />
        <Text variant="rowTitle" color="textHi" accessibilityRole="header">
          {t('people.visibility')}
        </Text>
      </View>
      <Text variant="meta" color="textMid">
        {t('people.squadScope')}
      </Text>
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
