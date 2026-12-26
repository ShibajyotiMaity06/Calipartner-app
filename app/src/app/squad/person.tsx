import { NavigationIcon } from '@calipartner/ui';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, RefreshControl, SafeAreaView, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Text } from '@calipartner/ui';
import { colors, layout } from '@calipartner/ui/v1';
import { HeaderActions } from '@/components/HeaderActions';
import { PartnerProfileDashboard } from '@/components/rooms/PartnerProfileDashboard';
import { SquadMemberControls } from '@/components/rooms/SquadMemberControls';
import { SquadVisibilityModal } from '@/components/rooms/SquadVisibilityModal';
import { useRoomActions } from '@/hooks/useRoomActions';
import { useSquadToday } from '@/hooks/useSquad';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import { SquadPersonPanel } from '@/components/rooms/SquadPersonPanel';
import { getSupabase } from '@/lib/supabase';
import {
  getPartnerProfileDashboard,
  type PartnerProfileDashboardData,
} from '@/services/partnerProfileService';
import { t } from '@/i18n';
import { memberName, useSquadStyles } from '@/components/rooms/SquadViews';

export default function SquadPersonScreen() {
  const styles = useSquadStyles();
  const params = useLocalSearchParams<{ room: string; member: string }>();
  const router = useRouter();
  const { localDate } = useCurrentLocalDate();
  const [visible, setVisible] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [dashboard, setDashboard] = useState<PartnerProfileDashboardData | null>(null);
  const [dashboardError, setDashboardError] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setVisible(true);
      return () => setVisible(false);
    }, []),
  );

  const squad = useSquadToday(params.room ?? null, visible);
  const actions = useRoomActions(params.room ?? null);
  const host = squad.data?.members.some((m) => m.is_self && m.role === 'host');
  const person = squad.data?.members.find((member) => member.user_id === params.member);

  const loadDashboard = useCallback(async () => {
    if (!params.room || !params.member || !visible) return;
    try {
      const next = await getPartnerProfileDashboard(params.room, params.member, localDate);
      setDashboard(next);
      setDashboardError(false);
    } catch {
      setDashboardError(true);
    }
  }, [params.room, params.member, visible, localDate]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  // Live updates via privacy-safe partner_sync_signals table.
  useEffect(() => {
    if (!params.room || !params.member || !visible) return;
    let channel: ReturnType<ReturnType<typeof getSupabase>['channel']> | null = null;
    try {
      channel = getSupabase()
        .channel(`partner-profile:${params.room}:${params.member}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'partner_sync_signals',
            filter: `user_id=eq.${params.member}`,
          },
          () => {
            if (AppState.currentState === 'active') void loadDashboard();
          },
        )
        .subscribe();
    } catch {
      // Realtime optional fallback
    }
    return () => {
      if (channel) void getSupabase().removeChannel(channel).catch(() => {});
    };
  }, [params.room, params.member, visible, loadDashboard]);

  const back = () =>
    router.canGoBack()
      ? router.back()
      : router.replace({ pathname: '/(tabs)/room', params: { room: params.room } });

  const refresh = async () => {
    setPullRefreshing(true);
    try {
      await Promise.all([squad.refresh(), loadDashboard()]);
    } finally {
      setPullRefreshing(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen} testID="screen-squad-person">
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={pullRefreshing} onRefresh={() => void refresh()} />
        }
      >
        <View style={styles.spread}>
          <View style={styles.row}>
            <Button
              variant="tertiary"
              fullWidth={false}
              label={t('squadDesign.back')}
              iconOnly
              icon={<NavigationIcon action="back" />}
              onPress={back}
              style={styles.back}
              accessibilityRole="button"
              accessibilityLabel={t('squadDesign.back')}
              testID="person-back"
            />
            <View>
              <Text variant="bodyS">{t('tabs.room')}</Text>
              <Text variant="title1">
                {person
                  ? memberName(person)
                  : dashboard?.profile.nickname ?? t('common.unavailable')}
              </Text>
            </View>
          </View>
          <View style={styles.row}>
            <HeaderActions />
            {params.room ? (
              <Button
                variant="tertiary"
                fullWidth={false}
                label="Privacy settings"
                iconOnly
                icon={<Ionicons name="ellipsis-vertical" size={20} color={colors.textHi} />}
                onPress={() => setPrivacyOpen(true)}
                style={{ minWidth: layout.minTouchTarget, minHeight: layout.minTouchTarget }}
                accessibilityRole="button"
                accessibilityLabel="Partner privacy settings"
                testID="btn-partner-privacy-menu"
              />
            ) : null}
          </View>
        </View>

        {squad.error ? (
          <View style={styles.card}>
            <Text accessibilityRole="alert">{t('common.errorBody')}</Text>
            <Button
              variant="secondary"
              label={t('common.retry')}
              onPress={() => void refresh()}
              testID="person-retry"
            />
          </View>
        ) : null}

        {visible && person ? (
          <SquadMemberControls
            roomId={params.room}
            person={person}
            onBlocked={back}
            onRemoveMember={
              host && !person.is_self && person.role !== 'host'
                ? async () => {
                    await actions.removeMember(person.user_id);
                    back();
                  }
                : undefined
            }
          />
        ) : null}

        {dashboard ? (
          <PartnerProfileDashboard data={dashboard} />
        ) : dashboardError && person ? (
          <SquadPersonPanel
            roomId={params.room}
            person={person}
            members={squad.data?.members ?? []}
            visible={visible}
          />
        ) : null}
      </ScrollView>

      {params.room ? (
        <SquadVisibilityModal
          visible={privacyOpen}
          roomId={params.room}
          onClose={() => {
            setPrivacyOpen(false);
            void loadDashboard();
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}
