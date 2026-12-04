import React from 'react';
import type { CompanionId } from '@calipartner/core';
import { CreateSquadSheetV1 } from './SquadTrialModalsV1';
import type { SquadConnectFlowProps } from './SquadConnectFlow';

export function SquadConnectModal({
  visible,
  onClose,
  isPlusOrPro,
  friends = [],
  onStartTrialSquad,
  onCreateSquad,
  onOpenPaywall,
  onJoinSquad,
}: SquadConnectFlowProps & {
  visible: boolean;
  onClose: () => void;
  onStartTrialSquad?: (
    name: string,
    friendIds?: string[],
    companionId?: CompanionId,
  ) => Promise<unknown>;
}) {
  return (
    <CreateSquadSheetV1
      visible={visible}
      isPlusOrPro={isPlusOrPro}
      onClose={onClose}
      friends={friends}
      onStartTrialSquad={onStartTrialSquad}
      onCreateSquad={onCreateSquad}
      onOpenPaywall={onOpenPaywall}
      onJoinSquad={onJoinSquad}
    />
  );
}
