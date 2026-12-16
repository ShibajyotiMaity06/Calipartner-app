import React, { useEffect, useId, useRef, useState } from 'react';
import * as RN from 'react-native';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import type { CompanionId, CompanionState } from '@calipartner/core';
import { useCompanion } from '@/hooks/useCompanion';
import { BUNDLED_EMBER_CLIPS, getBundledPoster } from '@/services/companionAssets';
import { resolveCompanionVideoSource } from '@/services/companionService';

export interface CompanionProps {
  character?: CompanionId;
  state?: CompanionState;
  size?: number;
  preview?: boolean;
  priority?: number;
  offScreen?: boolean;
  showPosterOnly?: boolean;
  onStateComplete?: (finishedState: CompanionState, nextState: CompanionState) => void;
  onPress?: (event: GestureResponderEvent) => void;
  accessibilityLabel?: string;
  testID?: string;
}

function ActiveCompanionVideo({
  source,
  loop,
  paused,
  size,
  onPlayToEnd,
}: {
  source: VideoSource;
  loop: boolean;
  paused: boolean;
  size: number;
  onPlayToEnd?: () => void;
}): React.JSX.Element {
  const AnimatedApi = Object.prototype.hasOwnProperty.call(RN, 'Animated')
    ? RN.Animated
    : undefined;
  const opacity = useRef(AnimatedApi?.Value ? new AnimatedApi.Value(0) : null).current;
  const player = useVideoPlayer(source, (instance) => {
    instance.loop = loop;
    instance.muted = true;
  });

  useEffect(() => {
    if (!AnimatedApi?.timing || !opacity) return;
    opacity.setValue(0);
    AnimatedApi.timing(opacity, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [AnimatedApi, source, opacity]);

  useEffect(() => {
    player.loop = loop;
    player.muted = true;
    if (paused) {
      player.pause();
      return;
    }
    // On the web, starting playback while a sheet is mounting can leave an
    // interrupted play promise when the initial video element is replaced.
    if (RN.Platform.OS === 'web' && player.status !== 'readyToPlay') {
      const ready = player.addListener('statusChange', ({ status }) => {
        if (status !== 'readyToPlay') return;
        ready.remove();
        player.play();
      });
      return () => ready.remove();
    }
    player.play();
  }, [player, loop, paused]);

  useEffect(() => {
    const sub = player.addListener?.('playToEnd', () => {
      onPlayToEnd?.();
    });
    return () => {
      sub?.remove?.();
    };
  }, [player, onPlayToEnd]);

  const videoEl = (
    <VideoView
      player={player}
      nativeControls={false}
      contentFit="contain"
      allowsPictureInPicture={false}
      fullscreenOptions={{ enable: false }}
      style={{ width: size, height: size }}
    />
  );

  if (AnimatedApi?.View && opacity) {
    return (
      <AnimatedApi.View style={[StyleSheet.absoluteFill, { opacity }]} pointerEvents="none">
        {videoEl}
      </AnimatedApi.View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {videoEl}
    </View>
  );
}

/**
 * Renders an animated companion character (Ember, Marlo, or Bean) backed by
 * local or cached R2 MP4 loops with crossfade and poster fallback when offscreen,
 * backgrounded, in Low Power Mode, Reduce Motion, or when the 2-player screen
 * budget is full.
 */
export function Companion({
  character,
  state = 'idle',
  size = 56,
  preview = false,
  priority = 1,
  offScreen = false,
  showPosterOnly = false,
  onStateComplete,
  onPress,
  accessibilityLabel,
  testID,
}: CompanionProps): React.JSX.Element {
  const slotId = useId();
  const {
    selectedCompanion,
    reduceMotion,
    appActive,
    lowPowerMode,
    activeSlotIds,
    registerPlayerSlot,
    unregisterPlayerSlot,
  } = useCompanion();

  const resolvedCharacter: CompanionId = character ?? selectedCompanion;
  const [effectiveState, setEffectiveState] = useState<CompanionState>(state);
  const [videoSource, setVideoSource] = useState<VideoSource>(null);

  useEffect(() => {
    setEffectiveState(state);
  }, [state]);

  const shouldAnimate =
    !showPosterOnly && !offScreen && !reduceMotion && appActive && !lowPowerMode;

  useEffect(() => {
    if (shouldAnimate) {
      registerPlayerSlot(slotId, priority);
    } else {
      unregisterPlayerSlot(slotId);
    }
    return () => {
      unregisterPlayerSlot(slotId);
    };
  }, [slotId, priority, shouldAnimate, registerPlayerSlot, unregisterPlayerSlot]);

  const hasSlot = activeSlotIds.has(slotId) || activeSlotIds.size === 0;
  const canPlayVideo = shouldAnimate && hasSlot;

  useEffect(() => {
    let active = true;
    if (!canPlayVideo) {
      setVideoSource(null);
      return;
    }

    if (resolvedCharacter === 'ember') {
      setVideoSource(BUNDLED_EMBER_CLIPS[effectiveState] ?? BUNDLED_EMBER_CLIPS.idle);
      return;
    }

    void resolveCompanionVideoSource(resolvedCharacter, effectiveState, { preview }).then((src) => {
      if (active) {
        setVideoSource(src);
      }
    });

    return () => {
      active = false;
    };
  }, [resolvedCharacter, effectiveState, preview, canPlayVideo]);

  const posterSource = getBundledPoster(resolvedCharacter, effectiveState);
  const clipLoops = effectiveState !== 'water';

  const handlePlayToEnd = () => {
    if (effectiveState === 'water') {
      setEffectiveState('idle');
      onStateComplete?.('water', 'idle');
    }
  };

  const containerStyle = [
    styles.tile,
    {
      width: size,
      height: size,
    },
  ];

  const RNImage = (
    Object.prototype.hasOwnProperty.call(RN, 'Image') ? RN.Image : 'Image'
  ) as typeof RN.Image;

  const inner = (
    <View style={containerStyle} testID={testID ?? 'companion-view'}>
      <RNImage
        source={posterSource}
        resizeMode="contain"
        style={{ width: size, height: size }}
        accessibilityElementsHidden
      />
      {canPlayVideo && videoSource != null ? (
        <ActiveCompanionVideo
          source={videoSource}
          loop={clipLoops}
          paused={!canPlayVideo}
          size={size}
          onPlayToEnd={handlePlayToEnd}
        />
      ) : null}
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? `${resolvedCharacter} ${effectiveState}`}
        style={({ pressed }) => [styles.pressable, pressed ? styles.pressed : null]}
        testID={testID ? `${testID}-pressable` : 'companion-pressable'}
      >
        {inner}
      </Pressable>
    );
  }

  return inner;
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressable: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});
