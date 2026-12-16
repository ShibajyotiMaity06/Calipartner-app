import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Alert: { alert: vi.fn() },
  Image: 'Image',
  Modal: ({
    visible,
    testID,
    children,
  }: {
    visible?: boolean;
    testID?: string;
    children?: React.ReactNode;
  }) => (visible ? React.createElement('View', { testID }, children) : null),
  Platform: { OS: 'web' },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (value: unknown) => value },
  TextInput: 'TextInput',
  View: 'View',
}));

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock('@/hooks/useBrowserModalBack', () => ({
  useBrowserModalBack: vi.fn(),
}));

vi.mock('@/components/companions/Companion', () => ({
  Companion: 'Companion',
}));

vi.mock('@calipartner/ui/v1', () => {
  const passThrough = (tag: string) => {
    const MockComponent = ({
      children,
      title,
      label,
      testID,
      ...rest
    }: Record<string, unknown> & { children?: React.ReactNode }) =>
      React.createElement(
        tag,
        { testID, ...rest },
        title as React.ReactNode,
        label as React.ReactNode,
        children,
      );
    MockComponent.displayName = tag;
    return MockComponent;
  };
  return {
    Text: passThrough('Text'),
    Badge: passThrough('Badge'),
    Card: passThrough('Card'),
    CheckIcon: 'CheckIcon',
    ScreenTitle: passThrough('ScreenTitle'),
    PrimaryButton: passThrough('PrimaryButton'),
    SecondaryButton: passThrough('SecondaryButton'),
    IconButton: passThrough('IconButton'),
    AvatarRing: 'AvatarRing',
    ProgressBar: 'ProgressBar',
    Radio: 'Radio',
    Sheet: ({
      visible,
      testID,
      children,
    }: {
      visible?: boolean;
      testID?: string;
      children?: React.ReactNode;
    }) => (visible ? React.createElement('Sheet', { testID }, children) : null),
    ChartBarIcon: 'ChartBarIcon',
    ChatBubbleIcon: 'ChatBubbleIcon',
    ChevronLeftIcon: 'ChevronLeftIcon',
    CloseIcon: 'CloseIcon',
    DumbbellIcon: 'DumbbellIcon',
    FlameIcon: 'FlameIcon',
    InfoCircleIcon: 'InfoCircleIcon',
    LockIcon: 'LockIcon',
    PauseIcon: 'PauseIcon',
    UsersIcon: 'UsersIcon',
    UtensilsIcon: 'UtensilsIcon',
    borders: { width: 1, selectedWidth: 1.5 },
    colors: {
      bg0: '#0E0B08',
      s1: '#1A1511',
      s2: '#241E18',
      s3: '#2F2821',
      hairline: '#3A3228',
      hairlineLit: '#85755F',
      textHi: '#F7F0E7',
      textMid: '#C9BCAC',
      textLo: '#9A8E7F',
      textOff: '#6F6558',
      apricot: '#F4B67D',
      onBrand: '#1C1109',
      danger: '#F65C58',
    },
    fonts: {
      display: 'Fraunces',
      regular: 'Manrope',
      semibold: 'Manrope',
      bold: 'Manrope',
    },
    layout: { screenPaddingX: 24, minTouchTarget: 44 },
    radius: {
      control: 12,
      iconTile: 14,
      chip: 16,
      input: 18,
      card: 22,
      hero: 28,
      sheet: 32,
      bar: 4,
      full: 999,
    },
    space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 },
  };
});

import {
  CreateSquadSheetV1,
  SquadTrialCardV1,
  TakeOverSquadSheetV1,
  TransferOwnershipModalV1,
  TrialEndingSheetV1,
} from './SquadTrialModalsV1';
import { SquadConnectModal } from './SquadConnectModal';
import { JoinByCodeModal } from './JoinByCodeModal';
import { LockedRoomPausedState } from './LockedRoomPausedState';
import { HomeSoftPromptCardV1, LockedFeatureSheetV1 } from '@/components/home/SoftPromptV1';
import {
  loadSoftPromptState,
  recordSoftPromptDismissed,
  recordSoftPromptShown,
} from '@/services/softPromptService';
import type { RoomSummary } from '@/types/rooms';

let tree: ReactTestRenderer | undefined;

describe('Squad trial, pause, ownership transfer & soft prompt v1 flows', () => {
  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(async () => {
    vi.useRealTimers();
    if (tree) {
      await act(async () => {
        tree?.unmount();
      });
      tree = undefined;
    }
  });

  it('passes friend loading and retry through the real squad creation wrapper and lists every connection', async () => {
    const retry = vi.fn();
    const base = {
      visible: true,
      isPlusOrPro: true,
      onCreateSquad: vi.fn(),
      onOpenPaywall: vi.fn(),
      onJoinSquad: vi.fn(),
      onClose: vi.fn(),
      onRetry: retry,
    };
    await act(async () => {
      tree = create(<SquadConnectModal {...base} loading />);
    });
    expect(tree!.root.findByProps({ testID: 'squad-friends-loading' })).toBeDefined();
    await act(async () => {
      tree!.update(<SquadConnectModal {...base} error />);
    });
    await act(async () => {
      tree!.root.findByProps({ testID: 'squad-retry-friends' }).props.onPress();
    });
    expect(retry).toHaveBeenCalledOnce();
    const people = Array.from({ length: 5 }, (_, i) => ({
      id: 'u' + i,
      username: 'trail_' + i,
      nickname: 'Friend ' + i,
      relationship: 'friends' as const,
      avatar_url: null,
      request_id: 'req' + i,
      is_public: false,
      training_style: '',
      bio: '',
      instagram_handle: '',
      website_url: '',
    }));
    await act(async () => {
      tree!.update(<SquadConnectModal {...base} friends={people} />);
    });
    for (const person of people)
      expect(tree!.root.findByProps({ testID: 'friend-chip-' + person.id })).toBeDefined();
    await act(async () => {
      tree!.root.findByProps({ testID: 'friend-chip-u4' }).props.onPress();
    });
    expect(
      tree!.root.findByProps({ testID: 'friend-chip-u4' }).props.accessibilityState.checked,
    ).toBe(true);
  });

  it('Screen 131: lets Free users start a no-card 7-day trial squad or switch to code/Pro', async () => {
    const startTrial = vi.fn().mockResolvedValue({ room_id: 'r1' });
    const openPaywall = vi.fn();
    const joinSquad = vi.fn();

    await act(async () => {
      tree = create(
        <CreateSquadSheetV1
          visible
          isPlusOrPro={false}
          onClose={vi.fn()}
          onStartTrialSquad={startTrial}
          onCreateSquad={vi.fn()}
          onOpenPaywall={openPaywall}
          onJoinSquad={joinSquad}
        />,
      );
    });

    expect(tree!.root.findByProps({ testID: 'create-squad-choice-step' })).toBeDefined();

    // Selecting Pro opens paywall on continue
    await act(async () => {
      tree!.root.findByProps({ testID: 'option-pro-squad' }).props.onPress();
    });
    await act(async () => {
      tree!.root.findByProps({ testID: 'btn-create-squad-continue' }).props.onPress();
    });
    expect(openPaywall).toHaveBeenCalledTimes(1);

    // Selecting trial opens Step 2 naming & submits create_trial_squad
    await act(async () => {
      tree!.root.findByProps({ testID: 'option-trial-squad' }).props.onPress();
    });
    await act(async () => {
      tree!.root.findByProps({ testID: 'btn-create-squad-continue' }).props.onPress();
    });
    await act(async () => {
      tree!.root.findByProps({ testID: 'input-squad-name' }).props.onChangeText('Morning Crew');
    });
    await act(async () => {
      await tree!.root.findByProps({ testID: 'btn-submit-create-squad' }).props.onPress();
    });
    expect(startTrial).toHaveBeenCalledWith('Morning Crew', undefined);
  });

  it('Screen 132: previews active codes for free join and paused codes for Pro ownership takeover', async () => {
    const joinByCode = vi.fn().mockResolvedValue({ room_id: 'r-active' });
    const takeOverPausedCode = vi.fn();
    const lookupCode = vi.fn().mockResolvedValueOnce({
      found: true,
      room_id: 'r-paused',
      name: 'Morning Crew',
      state: 'locked',
      member_count: 5,
      owner_name: 'Priya',
      is_frozen: true,
      is_member: false,
      can_join: false,
    });

    await act(async () => {
      tree = create(
        <JoinByCodeModal
          visible
          onClose={vi.fn()}
          onJoinByCode={joinByCode}
          onLookupCode={lookupCode}
          onTakeOverPausedCode={takeOverPausedCode}
        />,
      );
    });

    await act(async () => {
      tree!.root.findByProps({ testID: 'input-join-code' }).props.onChangeText('CREW-482');
    });
    await act(async () => {
      vi.advanceTimersByTime(250);
      await Promise.resolve();
    });

    expect(lookupCode).toHaveBeenCalledWith('CREW-482');
    expect(tree!.root.findByProps({ testID: 'join-code-preview-card' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'join-code-paused-notice' })).toBeDefined();

    await act(async () => {
      tree!.root.findByProps({ testID: 'btn-submit-join-code' }).props.onPress();
    });
    expect(takeOverPausedCode).toHaveBeenCalledWith('CREW-482', 'Morning Crew');
    expect(joinByCode).not.toHaveBeenCalled();
  });

  it('Screens 133 & 134: renders active 7-day trial banner and Day 6 ending sheet', async () => {
    vi.setSystemTime(new Date('2026-11-26T12:00:00Z'));
    const trialRoom: RoomSummary = {
      id: 'room-1',
      name: 'Morning Crew',
      code: 'CREW-482',
      state: 'active',
      role: 'host',
      member_count: 5,
      created_at: '2026-11-20T00:00:00Z',
      who_can_invite: 'host_only',
      host_on_trial: true,
      host_trial_started_at: '2026-11-21T00:00:00Z',
      host_trial_ends_at: '2026-11-28T00:00:00Z',
    };

    const onGoPro = vi.fn();
    const onTransfer = vi.fn();
    const onRemind = vi.fn();

    await act(async () => {
      tree = create(
        <>
          <SquadTrialCardV1 room={trialRoom} isOwner onGoPro={onGoPro} onTransfer={onTransfer} />
          <TrialEndingSheetV1
            visible
            roomName="Morning Crew"
            memberCount={5}
            endsAtIso="2026-11-28T00:00:00Z"
            daysRemaining={2}
            isOwner
            onGoPro={onGoPro}
            onTransfer={onTransfer}
            onRemindTomorrow={onRemind}
            onClose={vi.fn()}
          />
        </>,
      );
    });

    expect(tree!.root.findByProps({ testID: 'squad-trial-card' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'sheet-trial-ending' })).toBeDefined();
    await act(async () => {
      tree!.root.findByProps({ testID: 'btn-trial-keep-pro' }).props.onPress();
      tree!.root.findByProps({ testID: 'btn-ending-transfer' }).props.onPress();
      tree!.root.findByProps({ testID: 'btn-ending-remind-tomorrow' }).props.onPress();
    });
    expect(onGoPro).toHaveBeenCalledTimes(1);
    expect(onTransfer).toHaveBeenCalledTimes(1);
    expect(onRemind).toHaveBeenCalledTimes(1);
  });

  it('Screens 135, 136, 137 & 138: handles owner/member paused actions, transfer picker, and Pro takeover', async () => {
    const pausedRoom: RoomSummary = {
      id: 'room-locked',
      name: 'Morning Crew',
      code: 'CREW-482',
      state: 'locked',
      role: 'member',
      member_count: 5,
      created_at: '2026-11-20T00:00:00Z',
      who_can_invite: 'host_only',
      plan_holder_name: 'Priya',
      pending_transfer_to_me: true,
      pending_transfer_from_name: 'Priya',
    };

    const askOwner = vi.fn().mockResolvedValue(undefined);
    const takeOver = vi.fn();
    const sendTransfer = vi.fn().mockResolvedValue(undefined);
    const acceptTransfer = vi.fn();

    await act(async () => {
      tree = create(
        <>
          <LockedRoomPausedState
            room={pausedRoom}
            currentUserId="member-1"
            onKeepRoomGoing={vi.fn()}
            onTakeOverSquad={takeOver}
            onAskOwnerToResume={askOwner}
            onAcceptTransferWithPro={acceptTransfer}
          />
          <TransferOwnershipModalV1
            visible
            roomName="Morning Crew"
            currentUserId="owner-1"
            members={[
              {
                user_id: 'owner-1',
                username: 'priya',
                nickname: 'Priya',
              } as never,
              {
                user_id: 'member-1',
                username: 'jack',
                nickname: 'Jack',
              } as never,
            ]}
            onClose={vi.fn()}
            onSendRequest={sendTransfer}
          />
          <TakeOverSquadSheetV1
            visible
            squadName="Morning Crew"
            onClose={vi.fn()}
            onGoProAndTakeOver={acceptTransfer}
          />
        </>,
      );
    });

    expect(tree!.root.findByProps({ testID: 'paused-pending-transfer-banner' })).toBeDefined();
    const motivationCard = tree!.root.findByProps({ testID: 'paused-motivation-card' });
    expect(motivationCard).toBeDefined();
    expect(
      tree!.root
        .findAllByType('Text' as React.ElementType)
        .some((n) => String(n.props.children).includes('logged a workout')),
    ).toBe(true);
    await act(async () => {
      await tree!.root.findByProps({ testID: 'btn-ask-owner-resume' }).props.onPress();
      tree!.root.findByProps({ testID: 'btn-take-over-squad' }).props.onPress();
      await tree!.root.findByProps({ testID: 'btn-send-transfer-request' }).props.onPress();
      tree!.root.findByProps({ testID: 'btn-confirm-take-over' }).props.onPress();
    });
    expect(tree!.root.findByProps({ testID: 'transfer-sent-confirmation' })).toBeDefined();
    expect(tree!.root.findAllByProps({ testID: 'transfer-member-member-1' })).toHaveLength(0);

    expect(askOwner).toHaveBeenCalledTimes(1);
    expect(takeOver).toHaveBeenCalledTimes(1);
    expect(sendTransfer).toHaveBeenCalledWith('member-1');
    expect(acceptTransfer).toHaveBeenCalledTimes(1);
  });

  it('Screens 139–142: renders Home soft prompt cards, locked sheet, and persists 7d/15d cooldowns', async () => {
    const startTrial = vi.fn();
    const dismiss = vi.fn();
    await act(async () => {
      tree = create(
        <>
          <HomeSoftPromptCardV1 variant="home_tip" onStartTrial={startTrial} onDismiss={dismiss} />
          <HomeSoftPromptCardV1
            variant="first_meal"
            onStartTrial={startTrial}
            onHaveCode={vi.fn()}
            onDismiss={dismiss}
          />
          <LockedFeatureSheetV1
            visible
            memberName="Aman"
            onStartTrial={startTrial}
            onClose={dismiss}
          />
        </>,
      );
    });

    expect(tree!.root.findByProps({ testID: 'home-soft-prompt-tip' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'home-soft-prompt-first_meal' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'sheet-locked-feature' })).toBeDefined();

    const day1 = new Date('2026-11-20T10:00:00Z');
    await recordSoftPromptShown('u-cooldown', 'first_meal', day1);
    const afterFirstDismiss = await recordSoftPromptDismissed('u-cooldown', 'first_meal', day1);
    expect(afterFirstDismiss.dismissCount).toBe(1);
    expect(afterFirstDismiss.cooldownUntil).toBe('2026-11-27T10:00:00.000Z');

    const day10 = new Date('2026-11-30T10:00:00Z');
    const afterSecondDismiss = await recordSoftPromptDismissed('u-cooldown', 'streak_3', day10);
    expect(afterSecondDismiss.dismissCount).toBe(2);
    expect(afterSecondDismiss.cooldownUntil).toBe('2026-12-15T10:00:00.000Z');

    const loaded = await loadSoftPromptState('u-cooldown');
    expect(loaded.dismissCount).toBe(2);
  });

  it('InviteNeedsTrialSheetV1 gates solo free hosts until trial or Pro is started', async () => {
    const { InviteNeedsTrialSheetV1 } = await import('./SquadTrialModalsV1');
    const onStartTrial = vi.fn();
    const onGoPro = vi.fn();
    const onClose = vi.fn();

    await act(async () => {
      tree = create(
        <InviteNeedsTrialSheetV1
          visible
          roomName="Priya's Room"
          level={1}
          companionId="ember"
          trialEligible
          onStartTrial={onStartTrial}
          onGoPro={onGoPro}
          onClose={onClose}
        />,
      );
    });

    expect(tree!.root.findByProps({ testID: 'sheet-invite-needs-trial' })).toBeDefined();
    expect(JSON.stringify(tree!.toJSON())).toContain('invite friends');
    await act(async () => {
      tree!.root.findByProps({ testID: 'btn-invite-gate-primary' }).props.onPress();
    });
    expect(onStartTrial).toHaveBeenCalledOnce();
    expect(onGoPro).not.toHaveBeenCalled();

    await act(async () => {
      tree!.update(
        <InviteNeedsTrialSheetV1
          visible
          roomName="Priya's Room"
          level={2}
          companionId="bean"
          trialEligible={false}
          onStartTrial={onStartTrial}
          onGoPro={onGoPro}
          onClose={onClose}
        />,
      );
    });
    await act(async () => {
      tree!.root.findByProps({ testID: 'btn-invite-gate-primary' }).props.onPress();
    });
    expect(onGoPro).toHaveBeenCalledOnce();
    await act(async () => {
      tree!.root.findByProps({ testID: 'btn-invite-gate-not-now' }).props.onPress();
    });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
