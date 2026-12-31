import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { colors } from '@calipartner/ui/v1';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const OPENING_VIDEO = require('../../assets/opening-video.mp4') as number;
const MAX_SPLASH_MS = 4500;
const FADE_OUT_MS = 260;

export interface OpeningVideoSplashProps {
  onFinished: () => void;
}

function NativeOpeningVideo({ onFinished }: OpeningVideoSplashProps) {
  const opacity = useRef(new Animated.Value(1)).current;
  const doneRef = useRef(false);
  const [fading, setFading] = useState(false);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setFading(true);
    Animated.timing(opacity, {
      toValue: 0,
      duration: FADE_OUT_MS,
      useNativeDriver: true,
    }).start(() => onFinished());
  }, [opacity, onFinished]);

  const player = useVideoPlayer(OPENING_VIDEO, (p) => {
    p.loop = false;
    p.muted = true;
    p.volume = 0;
  });

  useEffect(() => {
    player.muted = true;
    player.volume = 0;
    try {
      player.play();
    } catch {
      finish();
    }
    const endSub = player.addListener('playToEnd', finish);
    const statusSub = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') finish();
    });
    const timer = setTimeout(finish, MAX_SPLASH_MS);
    return () => {
      endSub.remove();
      statusSub.remove();
      clearTimeout(timer);
    };
  }, [player, finish]);

  return (
    <Animated.View
      pointerEvents={fading ? 'none' : 'auto'}
      style={[styles.overlay, { opacity }]}
      testID="opening-video-splash"
      accessibilityLabel="CaliPartner"
    >
      <View style={styles.videoFrame}>
        <VideoView
          player={player}
          style={styles.video}
          contentFit="contain"
          nativeControls={false}
          allowsPictureInPicture={false}
        />
      </View>
    </Animated.View>
  );
}

/** Plays the muted brand opening video once on cold start, with immediate fallback on web/error. */
export function OpeningVideoSplash({ onFinished }: OpeningVideoSplashProps) {
  useEffect(() => {
    if (Platform.OS === 'web') onFinished();
  }, [onFinished]);

  if (Platform.OS === 'web') return null;
  return <NativeOpeningVideo onFinished={onFinished} />;
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.openingVideoBg,
    zIndex: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoFrame: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.openingVideoBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  video: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.openingVideoBg,
  },
});
