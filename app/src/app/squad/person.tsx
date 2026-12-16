import { NavigationIcon } from '@calipartner/ui';
import React, { useCallback, useState } from 'react';
import { RefreshControl, SafeAreaView, ScrollView, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Text } from '@calipartner/ui';
import { HeaderActions } from '@/components/HeaderActions';
import { SquadMemberControls } from '@/components/rooms/SquadMemberControls';
import { useRoomActions } from '@/hooks/useRoomActions';
import { useSquadToday } from '@/hooks/useSquad';
import { SquadPersonPanel } from '@/components/rooms/SquadPersonPanel';
import { t } from '@/i18n';
import { memberName, useSquadStyles } from '@/components/rooms/SquadViews';

export default function SquadPersonScreen() {
  const styles = useSquadStyles();

  const params = useLocalSearchParams<{ room: string; member: string }>(),
    router = useRouter();
  const [visible, setVisible] = useState(false);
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
  const back = () =>
    router.canGoBack()
      ? router.back()
      : router.replace({ pathname: '/(tabs)/room', params: { room: params.room } });
  const refresh = () => {
    void squad.refresh();
  };
  return (
    <SafeAreaView style={styles.screen} testID="screen-squad-person">
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={squad.loading} onRefresh={refresh} />}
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
                  : t(squad.loading ? 'common.loading' : 'common.unavailable')}
              </Text>
            </View>
          </View>
          <HeaderActions />
        </View>
        {squad.error ? (
          <View style={styles.card}>
            <Text accessibilityRole="alert">{t('common.errorBody')}</Text>
            <Button
              variant="secondary"
              label={t('common.retry')}
              onPress={refresh}
              testID="person-retry"
            />
          </View>
        ) : squad.loading && !person ? (
          <Text>{t('common.loading')}</Text>
        ) : !person ? (
          <Text>{t('common.unavailable')}</Text>
        ) : (
          <>
            {visible && (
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
            )}
            <SquadPersonPanel
              roomId={params.room}
              person={person}
              members={squad.data?.members ?? []}
              visible={visible}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
