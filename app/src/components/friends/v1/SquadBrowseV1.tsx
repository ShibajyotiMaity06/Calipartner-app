import { type as inputTypography } from '@calipartner/ui/v1';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { getCompanionDefinition } from '@calipartner/core';
import {
  Badge,
  Card,
  CheckIcon,
  Chip,
  CloseIcon,
  IconButton,
  PrimaryButton,
  SecondaryButton,
  Sheet,
  Switch,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { Companion } from '@/components/companions/Companion';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import {
  fetchDiscoverableSquads,
  fetchSquadJoinInbox,
  requestToJoinDiscoverableSquad,
  respondToSquadJoinRequest,
  updateSquadDiscoverability,
  type DiscoverableSquadGoal,
  type DiscoverableSquadSummary,
  type DiscoverableSquadTime,
  type SquadJoinInboxState,
} from '@/services/companionService';
import { t } from '@/i18n';

function goalChipLabel(goal: DiscoverableSquadGoal | null): string {
  if (goal === 'cut') return t('companionsV1.browseGoalCut');
  if (goal === 'build' || goal === 'bulk') return t('companionsV1.browseGoalBuild');
  if (goal === 'run') return t('companionsV1.browseGoalRun');
  return t('companionsV1.browseGoalAny');
}

function timeChipLabel(time: DiscoverableSquadTime | string): string {
  if (time === 'morning') return t('companionsV1.browseTimeMorning');
  if (time === 'evening') return t('companionsV1.browseTimeEvening');
  if (time === 'weekends') return t('companionsV1.browseTimeWeekends');
  return t('companionsV1.browseTimeEither');
}

export interface SquadBrowseViewV1Props {
  onSquadJoined?: () => void;
}

/**
 * Screens 149 & 150: Discoverable squads directory + filter chips + Squad Preview sheet.
 * Free and Pro users can browse discoverable squads and request to join.
 */
export function SquadBrowseViewV1({
  onSquadJoined: _onSquadJoined,
}: SquadBrowseViewV1Props): React.JSX.Element {
  const [goalFilter, setGoalFilter] = useState<DiscoverableSquadGoal | null>(null);
  const [timeFilter, setTimeFilter] = useState<DiscoverableSquadTime | null>(null);
  const [langFilter, setLangFilter] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [squads, setSquads] = useState<DiscoverableSquadSummary[]>([]);
  const [selectedSquad, setSelectedSquad] = useState<DiscoverableSquadSummary | null>(null);
  const [requestingId, setRequestingId] = useState<string | null>(null);

  const loadSquads = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchDiscoverableSquads({
        goal: goalFilter,
        preferredTime: timeFilter,
        language: langFilter,
      });
      setSquads(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setLoading(false);
    }
  }, [goalFilter, timeFilter, langFilter]);

  useEffect(() => {
    void loadSquads();
  }, [loadSquads]);

  const handleRequest = async (squad: DiscoverableSquadSummary) => {
    if (squad.has_pending_request || requestingId) return;
    setRequestingId(squad.id);
    setError(null);
    try {
      await requestToJoinDiscoverableSquad(squad.id);
      setSquads((prev) =>
        prev.map((item) => (item.id === squad.id ? { ...item, has_pending_request: true } : item)),
      );
      setSelectedSquad((prev) =>
        prev && prev.id === squad.id ? { ...prev, has_pending_request: true } : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setRequestingId(null);
    }
  };

  return (
    <View style={styles.browseContainer} testID="squad-browse-view">
      {/* Filter chips row */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        <Chip
          label={goalChipLabel(goalFilter)}
          selected={goalFilter !== null}
          onPress={() => {
            const cycle: Array<DiscoverableSquadGoal | null> = [null, 'cut', 'build', 'run'];
            const next = cycle[(cycle.indexOf(goalFilter) + 1) % cycle.length] ?? null;
            setGoalFilter(next);
          }}
          testID="browse-filter-goal"
        />
        <Chip
          label={timeFilter ? timeChipLabel(timeFilter) : t('companionsV1.browseTimeAny')}
          selected={timeFilter !== null}
          onPress={() => {
            const cycle: Array<DiscoverableSquadTime | null> = [
              null,
              'morning',
              'evening',
              'weekends',
            ];
            const next = cycle[(cycle.indexOf(timeFilter) + 1) % cycle.length] ?? null;
            setTimeFilter(next);
          }}
          testID="browse-filter-time"
        />
        <Chip
          label={langFilter ?? t('companionsV1.browseLangEnglish')}
          selected={langFilter !== null}
          onPress={() =>
            setLangFilter((prev) =>
              prev === null
                ? t('companionsV1.browseLangEnglish')
                : prev === t('companionsV1.browseLangEnglish')
                  ? t('companionsV1.browseLangHindi')
                  : null,
            )
          }
          testID="browse-filter-language"
        />
      </ScrollView>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.apricot} />
        </View>
      ) : error ? (
        <Card variant="default" testID="browse-squads-error">
          <Text variant="body" color="textMid">
            {error}
          </Text>
          <SecondaryButton
            title={t('common.retry')}
            onPress={() => void loadSquads()}
            style={styles.mtSm}
          />
        </Card>
      ) : squads.length === 0 ? (
        <Card variant="default" testID="browse-squads-empty">
          <Text variant="titleS" color="textHi">
            {t('companionsV1.browseEmptyTitle')}
          </Text>
          <Text variant="body" color="textLo" style={styles.mtXs}>
            {t('companionsV1.browseEmptyBody')}
          </Text>
        </Card>
      ) : (
        <View style={styles.listStack}>
          {squads.map((squad) => {
            const busy = requestingId === squad.id;
            return (
              <Card
                key={squad.id}
                variant="default"
                onPress={() => setSelectedSquad(squad)}
                accessibilityLabel={squad.name}
                testID={`browse-squad-card-${squad.id}`}
              >
                <View style={styles.squadRow}>
                  <Companion character={squad.companion_id} state="idle" size={54} showPosterOnly />
                  <View style={styles.flex}>
                    <Text variant="titleS" color="textHi">
                      {squad.name}
                    </Text>
                    <Text variant="meta" color="textLo" tabular style={styles.mtXs}>
                      {t('companionsV1.browseSquadMeta', {
                        level: squad.level,
                        members: squad.member_count,
                        activity: squad.activity_label,
                      })}
                    </Text>
                    <View style={styles.tagRow}>
                      {squad.browse_goal ? (
                        <Badge label={goalChipLabel(squad.browse_goal)} variant="outlinePro" />
                      ) : null}
                      <Badge label={timeChipLabel(squad.browse_time)} variant="outlinePro" />
                    </View>
                  </View>
                  <Pressable
                    disabled={squad.has_pending_request || busy}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      void handleRequest(squad);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={
                      squad.has_pending_request
                        ? t('companionsV1.browseRequestedBadge')
                        : `${t('companionsV1.browseRequestBtn')} ${squad.name}`
                    }
                    style={[
                      styles.requestPill,
                      squad.has_pending_request ? styles.requestedPill : null,
                    ]}
                    testID={`browse-request-btn-${squad.id}`}
                  >
                    <Text variant="label" color={squad.has_pending_request ? 'textLo' : 'apricot'}>
                      {squad.has_pending_request
                        ? t('companionsV1.browseRequestedBadge')
                        : t('companionsV1.browseRequestBtn')}
                    </Text>
                  </Pressable>
                </View>
              </Card>
            );
          })}
        </View>
      )}

      <Text variant="meta" color="textLo" style={styles.footnote}>
        {t('companionsV1.browseFootnote')}
      </Text>

      {/* Screen 150: Squad preview sheet */}
      <Sheet
        visible={Boolean(selectedSquad)}
        onClose={() => setSelectedSquad(null)}
        accessibilityLabel={selectedSquad?.name ?? t('companionsV1.finderTabSquads')}
        testID="squad-browse-preview-sheet"
      >
        {selectedSquad ? (
          <View style={styles.sheetStack}>
            <View style={styles.sheetHeader}>
              <Companion
                character={selectedSquad.companion_id}
                state="idle"
                size={68}
                showPosterOnly
              />
              <View style={styles.flex}>
                <Text variant="titleM" color="textHi">
                  {selectedSquad.name}
                </Text>
                <Text variant="meta" color="textLo" tabular>
                  {`${getCompanionDefinition(selectedSquad.companion_id).name} · Level ${selectedSquad.level}`}
                </Text>
              </View>
              <IconButton
                icon={<CloseIcon size={18} color={colors.textHi} />}
                inSheet
                accessibilityLabel={t('common.cancel')}
                onPress={() => setSelectedSquad(null)}
                testID="close-squad-browse-preview"
              />
            </View>

            <View style={styles.tagRow}>
              <Badge
                label={t('companionsV1.squadPreviewMembers', {
                  count: selectedSquad.member_count,
                  cap: selectedSquad.member_cap,
                })}
                variant="outlinePro"
              />
              {selectedSquad.browse_goal ? (
                <Badge label={goalChipLabel(selectedSquad.browse_goal)} variant="pro" />
              ) : null}
              <Badge label={timeChipLabel(selectedSquad.browse_time)} variant="outlinePro" />
            </View>

            {selectedSquad.browse_bio ? (
              <Text variant="body" color="textMid">
                {selectedSquad.browse_bio}
              </Text>
            ) : null}

            <View style={styles.checkLine}>
              <CheckIcon size={14} color={colors.apricot} />
              <Text variant="meta" color="textLo">
                {t('companionsV1.squadPreviewJoinedNote')}
              </Text>
            </View>

            <PrimaryButton
              title={
                selectedSquad.has_pending_request
                  ? t('companionsV1.squadPreviewRequestedCta')
                  : t('companionsV1.squadPreviewRequestCta')
              }
              disabled={selectedSquad.has_pending_request || requestingId === selectedSquad.id}
              loading={requestingId === selectedSquad.id}
              onPress={() => void handleRequest(selectedSquad)}
              testID="btn-squad-preview-request-join"
            />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

export interface SquadJoinRequestsSheetV1Props {
  visible: boolean;
  roomId: string;
  onClose: () => void;
  onUpdated?: () => void;
}

/**
 * Screen 151: Squad owner Discoverable toggle, listing metadata, and Pending Join Requests inbox.
 */
export function SquadJoinRequestsSheetV1({
  visible,
  roomId,
  onClose,
  onUpdated,
}: SquadJoinRequestsSheetV1Props): React.JSX.Element {
  useBrowserModalBack(visible, onClose);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [inbox, setInbox] = useState<SquadJoinInboxState | null>(null);
  const [discoverable, setDiscoverable] = useState(false);
  const [goal, setGoal] = useState<DiscoverableSquadGoal>('cut');
  const [preferredTime, setPreferredTime] = useState<DiscoverableSquadTime>('morning');
  const [bio, setBio] = useState('');

  const loadInbox = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSquadJoinInbox(roomId);
      setInbox(data);
      setDiscoverable(data.is_discoverable);
      if (data.browse_goal) setGoal(data.browse_goal);
      if (data.browse_time) setPreferredTime(data.browse_time);
      setBio(data.browse_bio ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    if (!visible) return;
    setStatusMsg(null);
    void loadInbox();
  }, [visible, loadInbox]);

  const handleSaveListing = async () => {
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      await updateSquadDiscoverability({
        roomId,
        isDiscoverable: discoverable,
        goal,
        preferredTime,
        bio,
      });
      setStatusMsg(t('companionsV1.discoverableSaved'));
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setSaving(false);
    }
  };

  const handleRespond = async (requestId: string, accept: boolean) => {
    setActingId(requestId);
    setError(null);
    try {
      await respondToSquadJoinRequest(requestId, accept);
      setInbox((prev) =>
        prev
          ? {
              ...prev,
              requests: prev.requests.filter((r) => r.id !== requestId),
            }
          : prev,
      );
      if (accept) onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setActingId(null);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={t('companionsV1.joinRequestsTitle')}
      testID="squad-join-requests-sheet"
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.sheetScroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.sheetHeader}>
          <Text variant="titleM" color="textHi" style={styles.flex}>
            {t('companionsV1.joinRequestsTitle')}
          </Text>
          <IconButton
            icon={<CloseIcon size={18} color={colors.textHi} />}
            inSheet
            accessibilityLabel={t('common.cancel')}
            onPress={onClose}
            testID="close-squad-join-requests"
          />
        </View>

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={colors.apricot} />
          </View>
        ) : (
          <View style={styles.sheetStack}>
            <Card variant="inner">
              <View style={styles.toggleRow}>
                <View style={styles.flex}>
                  <Text variant="rowTitle" color="textHi">
                    {t('companionsV1.discoverableTitle')}
                  </Text>
                  <Text variant="meta" color="textLo" style={styles.mtXs}>
                    {t('companionsV1.discoverableSub')}
                  </Text>
                </View>
                <Switch
                  value={discoverable}
                  onValueChange={setDiscoverable}
                  accessibilityLabel={t('companionsV1.discoverableTitle')}
                  testID="switch-squad-discoverable"
                />
              </View>

              <Text variant="eyebrow" color="textLo" style={styles.mtMd}>
                {t('companionsV1.discoverableGoalLabel')}
              </Text>
              <View style={styles.tagRow}>
                {(['cut', 'build', 'run', 'maintain'] as const).map((g) => (
                  <Chip
                    key={g}
                    label={goalChipLabel(g)}
                    selected={goal === g}
                    onPress={() => setGoal(g)}
                    testID={`discoverable-goal-${g}`}
                  />
                ))}
              </View>

              <Text variant="eyebrow" color="textLo" style={styles.mtMd}>
                {t('companionsV1.discoverableTimeLabel')}
              </Text>
              <View style={styles.tagRow}>
                {(['morning', 'evening', 'weekends', 'either'] as const).map((slot) => (
                  <Chip
                    key={slot}
                    label={timeChipLabel(slot)}
                    selected={preferredTime === slot}
                    onPress={() => setPreferredTime(slot)}
                    testID={`discoverable-time-${slot}`}
                  />
                ))}
              </View>

              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder={t('companionsV1.discoverableBioPlaceholder')}
                placeholderTextColor={colors.textOff}
                style={styles.bioInput}
                testID="input-discoverable-bio"
              />

              {statusMsg ? (
                <Text variant="meta" color="apricot" style={styles.mtXs}>
                  {statusMsg}
                </Text>
              ) : null}

              <SecondaryButton
                title={saving ? t('common.loading') : t('companionsV1.discoverableSave')}
                disabled={saving}
                onPress={() => void handleSaveListing()}
                style={styles.mtSm}
                testID="btn-save-discoverable"
              />
            </Card>

            {error ? (
              <Text variant="meta" color="danger">
                {error}
              </Text>
            ) : null}

            <Text variant="eyebrow" color="textLo" style={styles.mtSm}>
              {t('companionsV1.joinRequestsPendingEyebrow', {
                count: inbox?.requests.length ?? 0,
              })}
            </Text>

            {!inbox || inbox.requests.length === 0 ? (
              <Card variant="default" testID="join-requests-empty">
                <Text variant="body" color="textLo">
                  {t('companionsV1.joinRequestsEmpty')}
                </Text>
              </Card>
            ) : (
              inbox.requests.map((req) => (
                <Card key={req.id} variant="default" testID={`join-request-card-${req.id}`}>
                  <View style={styles.reqHeader}>
                    <View style={styles.flex}>
                      <Text variant="rowTitle" color="textHi">
                        {req.nickname}
                      </Text>
                      <Text variant="meta" color="textLo" style={styles.mtXs}>
                        {`${req.goal_band} · ${timeChipLabel(req.preferred_time)} · ${req.age_band}`}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.reqBtnRow}>
                    <PrimaryButton
                      title={t('companionsV1.approveBtn')}
                      loading={actingId === req.id}
                      disabled={actingId !== null}
                      onPress={() => void handleRespond(req.id, true)}
                      style={styles.flex}
                      testID={`btn-approve-req-${req.id}`}
                    />
                    <SecondaryButton
                      title={t('companionsV1.declineBtn')}
                      disabled={actingId !== null}
                      onPress={() => void handleRespond(req.id, false)}
                      style={styles.flex}
                      testID={`btn-decline-req-${req.id}`}
                    />
                  </View>
                </Card>
              ))
            )}
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  browseContainer: {
    flex: 1,
    gap: space.md,
  },
  filterRow: {
    gap: space.xs,
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xs,
  },
  centerBox: {
    paddingVertical: space.xl,
    alignItems: 'center',
  },
  listStack: {
    gap: space.sm,
    paddingHorizontal: layout.screenPaddingX,
  },
  squadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
    marginTop: space.xs,
  },
  requestPill: {
    minWidth: 78,
    minHeight: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    borderWidth: borders.width,
    borderColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  requestedPill: {
    borderColor: colors.hairline,
  },
  footnote: {
    paddingHorizontal: layout.screenPaddingX,
    marginTop: space.xs,
  },
  sheetScroll: {
    gap: space.md,
    paddingBottom: space.xl,
  },
  sheetStack: {
    gap: space.md,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  checkLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  bioInput: {
    fontFamily: inputTypography.body.fontFamily,
    marginTop: space.md,
    minHeight: 44,
    borderRadius: radius.control,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    backgroundColor: colors.bg0,
    color: colors.textHi,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
  reqHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reqBtnRow: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.sm,
  },
  flex: {
    flex: 1,
  },
  mtXs: {
    marginTop: space.xs,
  },
  mtSm: {
    marginTop: space.sm,
  },
  mtMd: {
    marginTop: space.md,
  },
});
