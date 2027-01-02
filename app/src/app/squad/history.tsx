import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DropletIcon,
  DumbbellIcon,
  PulseIcon,
  Text,
  UtensilsIcon,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';

const CATEGORIES = [
  {
    key: 'steps',
    title: 'Steps History',
    subtitle: 'View past step logs',
  },
  {
    key: 'workout',
    title: 'Workout History',
    subtitle: 'View past workouts',
  },
  {
    key: 'food',
    title: 'Food History',
    subtitle: 'View past food logs',
  },
  {
    key: 'water',
    title: 'Water History',
    subtitle: 'View past water intake',
  },
] as const;

export default function SquadHistoryHubScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ room: string; member?: string; name?: string }>();

  const openCategory = (key: string) => {
    const query = new URLSearchParams();
    if (params.room) query.set('room', params.room);
    if (params.member) query.set('member', params.member);
    if (params.name) query.set('name', params.name);
    router.push(`/squad/history/${key}?${query.toString()}` as Href);
  };

  return (
    <SafeAreaView style={styles.root} testID="screen-squad-history-hub">
      <View style={styles.header}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/room'))}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
          testID="history-hub-back"
        >
          <ChevronLeftIcon size={20} color={colors.textHi} />
        </Pressable>
        <Text variant="titleS" color="textHi" style={styles.headerTitle}>
          Squad History
        </Text>
        <View style={styles.spacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {CATEGORIES.map((item) => (
          <Pressable
            key={item.key}
            onPress={() => openCategory(item.key)}
            style={styles.rowCard}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            testID={`history-hub-${item.key}`}
          >
            <View style={styles.iconCircle}>
              {item.key === 'steps' ? (
                <PulseIcon size={22} color={colors.apricot} />
              ) : item.key === 'workout' ? (
                <DumbbellIcon size={22} color={colors.apricot} />
              ) : item.key === 'food' ? (
                <UtensilsIcon size={22} color={colors.apricot} />
              ) : (
                <DropletIcon size={22} color={colors.apricot} />
              )}
            </View>
            <View style={styles.textWrap}>
              <Text variant="titleS" color="textHi" style={styles.rowTitle}>
                {item.title}
              </Text>
              <Text variant="meta" color="textLo">
                {item.subtitle}
              </Text>
            </View>
            <ChevronRightIcon size={18} color={colors.textLo} />
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.sm,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
  },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: fonts.bold },
  iconBtn: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spacer: { width: layout.minTouchTarget },
  content: {
    padding: layout.screenPaddingX,
    gap: space.md,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.s1,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: space.lg,
    minHeight: 82,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: fonts.bold },
});
