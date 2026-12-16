import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import type { RoomSummary } from '@/types/rooms';
const state = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('react-native', () => ({
  Pressable: 'Pressable',
  Platform: { OS: 'web' },
  Animated: {
    View: 'AnimatedView',
    Value: class {
      setValue() {}
      stopAnimation() {}
    },
    timing: () => ({ start() {} }),
  },
  PanResponder: { create: (handlers: unknown) => ({ panHandlers: handlers }) },
  View: 'View',
  StyleSheet: { create: (value: unknown) => value },
  useWindowDimensions: () => ({ width: 390, fontScale: 1 }),
}));
vi.mock('expo-router', () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('@calipartner/ui', async () => ({
  Button: (await import('@/test/ButtonStub')).ButtonStub,
  ...(await import('../../../../packages/ui/src/tokens')),
  Text: 'Text',
}));
vi.mock('./HomeSquadLeaderboard', () => ({ HomeSquadLeaderboard: 'HomeSquadLeaderboard' }));
vi.mock('./EditSquadName', () => ({ EditSquadName: 'EditSquadName' }));
import { HomeSquads } from './HomeSquads';
let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  vi.clearAllMocks();
});
const rooms = [
  { id: 'pair', name: 'Our pair', member_count: 2, member_cap: 2, state: 'active' },
  { id: 'large', name: 'Our squad', member_count: 20, member_cap: 20, state: 'active' },
] as RoomSummary[];
it('uses actual pair and 20-person counts, opens the selected squad and scrolls to a create action', async () => {
  await act(async () => {
    renderer = create(
      <HomeSquads rooms={rooms} loading={false} error={null} onRetry={vi.fn()} visible />,
    );
  });
  const panels = () => renderer.root.findAllByType('HomeSquadLeaderboard' as React.ElementType);
  expect(panels().map((panel) => panel.props.memberCount)).toEqual([2, 20]);
  expect(panels().map((panel) => panel.props.visible)).toEqual([true, false]);
  await act(async () =>
    renderer.root
      .findByProps({ testID: 'home-squad-carousel' })
      .props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }),
  );
  expect(panels().map((panel) => panel.props.visible)).toEqual([false, true]);
  renderer.root.findByProps({ testID: 'home-squad-card-large' }).props.onPress();
  expect(state.push).toHaveBeenLastCalledWith({
    pathname: '/(tabs)/room',
    params: { room: 'large' },
  });
  renderer.root.findByProps({ testID: 'home-create-squad-end' }).props.onPress();
  expect(state.push).toHaveBeenLastCalledWith({
    pathname: '/(tabs)/room',
    params: { action: 'create', returnTo: 'home' },
  });
  renderer.root.findByProps({ testID: 'home-open-friends' }).props.onPress();
  expect(state.push).toHaveBeenLastCalledWith('/friends?tab=connections');
  expect(state.push).toHaveBeenCalledTimes(3);
});
it('shows empty, loading and retry states without inventing a squad', async () => {
  const retry = vi.fn();
  await act(async () => {
    renderer = create(<HomeSquads rooms={[]} loading error={null} onRetry={retry} visible />);
  });
  expect(renderer.root.findAllByType('HomeSquadLeaderboard' as React.ElementType)).toHaveLength(0);
  expect(renderer.root.findByProps({ testID: 'home-create-squad-end' })).toBeDefined();
  await act(async () =>
    renderer.update(
      <HomeSquads
        rooms={[]}
        loading={false}
        error={new Error('offline')}
        onRetry={retry}
        visible
      />,
    ),
  );
  renderer.root.findByProps({ testID: 'home-squad-retry' }).props.onPress();
  expect(retry).toHaveBeenCalledOnce();
});
it('uses the full available width for the empty-Squad create card', async () => {
  await act(async () => {
    renderer = create(
      <HomeSquads rooms={[]} loading={false} error={null} onRetry={vi.fn()} visible />,
    );
  });
  expect(
    renderer.root.findByProps({ testID: 'home-create-squad-end' }).props.style.at(-1).width,
  ).toBe('100%');
  expect(renderer.root.findByProps({ testID: 'home-squad-carousel' }).props.style.overflow).toBe(
    'hidden',
  );
});

it('keeps card widths equal and shrinks the selected carousel height when notification space clears', async () => {
  await act(async () => {
    renderer = create(
      <HomeSquads rooms={rooms} loading={false} error={null} onRetry={vi.fn()} visible />,
    );
  });
  const carousel = renderer.root.findByProps({ testID: 'home-squad-carousel' });
  expect(carousel.props.style.overflow).toBe('hidden');
  const first = renderer.root.findByProps({ testID: 'home-squad-card-pair' }).props.style;
  const second = renderer.root.findByProps({ testID: 'home-squad-card-large' }).props.style;
  const createCard = renderer.root.findByProps({ testID: 'home-create-squad-end' }).props.style;
  await act(async () =>
    renderer.root
      .findByProps({ testID: 'home-squad-card-large' })
      .props.onLayout({ nativeEvent: { layout: { height: 440 } } }),
  );
  await act(async () =>
    renderer.root
      .findByProps({ testID: 'home-squad-card-pair' })
      .props.onLayout({ nativeEvent: { layout: { height: 330 } } }),
  );
  expect(renderer.root.findByProps({ testID: 'home-squad-carousel' }).props.style.height).toBe(330);
  await act(async () =>
    renderer.root
      .findByProps({ testID: 'home-squad-card-pair' })
      .props.onLayout({ nativeEvent: { layout: { height: 286 } } }),
  );
  expect(renderer.root.findByProps({ testID: 'home-squad-carousel' }).props.style.height).toBe(286);
  expect(
    renderer.root.findByProps({ testID: 'home-create-squad-end' }).props.style[1].minHeight,
  ).toBe(286);
  expect(first[1].width).toBe(second[1].width);
  expect(first[1].width).toBe(createCard[1].width);
  expect(
    renderer.root
      .findAllByType('HomeSquadLeaderboard' as React.ElementType)
      .map((panel) => panel.props.visible),
  ).toEqual([true, false]);
  expect(renderer.root.findAllByType('SquadCheckInFeed' as React.ElementType)).toHaveLength(0);
});

it('limits even a long fling to one card and lets the next gesture advance one more', async () => {
  const moreRooms = [...rooms, { ...rooms[1]!, id: 'third' }, { ...rooms[1]!, id: 'fourth' }];
  await act(async () => {
    renderer = create(
      <HomeSquads rooms={moreRooms} loading={false} error={null} onRetry={vi.fn()} visible />,
    );
  });
  const carousel = () => renderer.root.findByProps({ testID: 'home-squad-carousel' });
  const panels = () => renderer.root.findAllByType('HomeSquadLeaderboard' as React.ElementType);

  await act(async () => {
    carousel().props.onPanResponderGrant();
    carousel().props.onPanResponderMove(null, { dx: -5000, dy: 0 });
    carousel().props.onPanResponderRelease(null, { dx: -5000, vx: -3 });
  });
  expect(panels().map((panel) => panel.props.visible)).toEqual([false, true, false, false]);

  await act(async () => {
    carousel().props.onPanResponderGrant();
    carousel().props.onPanResponderRelease(null, { dx: -5000, vx: -3 });
  });
  expect(panels().map((panel) => panel.props.visible)).toEqual([false, false, true, false]);
  expect(renderer.root.findAllByType('EditSquadName' as React.ElementType)).toHaveLength(0);
});

it('supports navigating cards using left and right arrows beside the friends button', async () => {
  await act(async () => {
    renderer = create(
      <HomeSquads rooms={rooms} loading={false} error={null} onRetry={vi.fn()} visible />,
    );
  });
  const prevBtn = () => renderer.root.findByProps({ testID: 'home-squad-prev' });
  const nextBtn = () => renderer.root.findByProps({ testID: 'home-squad-next' });
  const panels = () => renderer.root.findAllByType('HomeSquadLeaderboard' as React.ElementType);

  expect(prevBtn().props.disabled).toBe(true);
  expect(nextBtn().props.disabled).toBe(false);
  expect(panels().map((p) => p.props.visible)).toEqual([true, false]);

  // Click next arrow
  await act(async () => {
    nextBtn().props.onPress();
  });
  expect(panels().map((p) => p.props.visible)).toEqual([false, true]);
  expect(prevBtn().props.disabled).toBe(false);

  // Click next arrow again to reach create card (index 2)
  await act(async () => {
    nextBtn().props.onPress();
  });
  expect(nextBtn().props.disabled).toBe(true);
  expect(prevBtn().props.disabled).toBe(false);

  // Click prev arrow back to second squad
  await act(async () => {
    prevBtn().props.onPress();
  });
  expect(panels().map((p) => p.props.visible)).toEqual([false, true]);

  // Click prev arrow back to first squad
  await act(async () => {
    prevBtn().props.onPress();
  });
  expect(panels().map((p) => p.props.visible)).toEqual([true, false]);
  expect(prevBtn().props.disabled).toBe(true);
});
