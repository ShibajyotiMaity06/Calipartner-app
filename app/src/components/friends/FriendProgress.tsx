import React, { useEffect, useState, useRef } from 'react';
import { AppState, View } from 'react-native';
import { Button, Text, HiddenMetric, space, Card } from '@calipartner/ui';
import { Switch, layout } from '@calipartner/ui/v1';
import { useAuth } from '@/contexts/AuthContext';
import { t, getLocale } from '@/i18n';
import { getSupabase } from '@/lib/supabase';
import { generateClientUuid } from '@/services/foodService';

const fields = [
  'height',
  'weight',
  'goal',
  'nutrition',
  'meals',
  'workouts',
  'steps',
  'water',
] as const;
type Field = (typeof fields)[number];
interface Shared {
  height: number;
  weight: number;
  goal: 'cut' | 'bulk' | 'maintain';
  steps: number;
  water: number;
  nutrition: { protein: number; carbs: number; fat: number; percent: number | null };
  meals: {
    section: 'breakfast' | 'lunch' | 'dinner' | 'snacks' | 'extra';
    name: string;
    amount: number;
    unit: string;
  }[];
  workouts: {
    name: string;
    minutes: number;
    sets: { name: string; reps: number | null; kg: number | null }[] | null;
  }[];
}
interface Snapshot {
  request: string;
  revision: string | null;
  fields: Field[];
  date: string | null;
  progress: Partial<Shared>;
}

function detail(p: Partial<Shared>, field: Field) {
  if (p[field] == null) return t('friendSharing.none');
  switch (field) {
    case 'goal':
      return t(`friendSharing.${p.goal!}`);
    case 'height':
      return t('friendSharing.cm', { value: p.height! });
    case 'weight':
      return t('friendSharing.kg', { value: p.weight! });
    case 'water':
      return t('friendSharing.ml', { value: p.water! });
    case 'steps':
      return p.steps!.toLocaleString(getLocale());
    case 'nutrition': {
      const { protein, carbs, fat, percent } = p.nutrition!;
      return [
        percent != null ? t('friendSharing.pct', { value: percent }) : null,
        t('friendSharing.macros', { protein, carbs, fat }),
      ]
        .filter(Boolean)
        .join('\n');
    }
    case 'meals':
      if (!p.meals?.length) return t('friendSharing.none');
      return p.meals
        .map((m) => [t(`friendSharing.${m.section}`), m.name, m.amount + ' ' + m.unit].join(' · '))
        .join('\n');
    case 'workouts':
      if (!p.workouts?.length) return t('friendSharing.none');
      return p.workouts
        .map((w) =>
          [
            t('friendSharing.session', { name: w.name, minutes: w.minutes }),
            ...(w.sets ?? []).map((s) =>
              [
                s.name,
                s.reps != null ? t('friendSharing.reps', { value: s.reps }) : null,
                s.kg != null ? t('friendSharing.kg', { value: s.kg }) : null,
              ]
                .filter(Boolean)
                .join(' · '),
            ),
          ].join('\n'),
        )
        .join('\n');
  }
}

type ProgressProps = { friend: string; name: string; children?: React.ReactNode };
export function FriendProgress(props: ProgressProps) {
  const { user } = useAuth();
  return user ? <ProgressView key={user.id + props.friend} {...props} /> : null;
}
function ProgressView({ friend, name, children }: ProgressProps) {
  const [offset, day] = useState(0);
  const [reload, refresh] = useState(0);
  const [data, set] = useState<Snapshot | null>(null);
  const [draft, edit] = useState<Field[]>([]);
  const [status, mark] = useState<'loading' | 'error' | 'ready' | 'saving' | 'saved' | 'failed'>(
    'loading',
  );
  const pending = useRef<string | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);
  const [active, foreground] = useState(true);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      foreground(state === 'active');
      if (state !== 'active') {
        set(null);
        mark('loading');
      }
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    const id = ++generation.current;
    busy.current = false;
    pending.current = null;
    set(null);
    mark('loading');
    if (!active) return;
    void (async () => {
      try {
        const res = await getSupabase().rpc('get_friend_progress', {
          p_friend: friend,
          p_days_ago: offset,
        });
        if (res.error || !res.data) throw Error();
        if (id !== generation.current) return;
        const snapshot = res.data as Snapshot;
        set(snapshot);
        edit(snapshot.fields);
        mark('ready');
      } catch {
        if (id === generation.current) mark('error');
      }
    })();
    return () => {
      generation.current = id + 1;
    };
  }, [friend, offset, reload, active]);

  if (!data)
    return (
      <>
        {status === 'error' ? (
          <View>
            <Text accessibilityRole="alert">{t('friendSharing.error')}</Text>
            <Button
              variant="secondary"
              label={t('common.retry')}
              onPress={() => refresh((n) => n + 1)}
              testID="friend-retry"
            />
          </View>
        ) : (
          <Text>{t('launch.loading')}</Text>
        )}
        {children}
      </>
    );
  const saving = status === 'saving';
  const dirty = fields.some((f) => draft.includes(f) !== data.fields.includes(f));
  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    mark('saving');
    const id = generation.current;
    try {
      const revision = (pending.current ??= generateClientUuid());
      const result = await getSupabase().rpc('set_friend_progress', {
        p_friend: friend,
        p_request: data.request,
        p_fields: draft,
        p_revision: revision,
        p_previous: data.revision,
      });
      if (result.error || result.data !== revision) throw Error();
      if (id !== generation.current) return;
      set({ ...data, fields: draft, revision });
      pending.current = null;
      mark('saved');
    } catch {
      if (id === generation.current) mark('failed');
    } finally {
      if (id === generation.current) busy.current = false;
    }
  };
  return (
    <>
      <Card style={{ gap: space[3] }} testID="friend-sharing">
        <Text variant="heading" accessibilityRole="header">
          {t('friendSharing.settings', { name })}
        </Text>
        <Text variant="bodyS">{t('friendSharing.info')}</Text>
        {fields.map((f) => (
          <View
            key={f}
            style={{
              minHeight: layout.navRowHeight,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space[2],
            }}
          >
            <Text style={{ flex: 1 }}>{t(`friendSharing.${f}`)}</Text>
            <Switch
              accessibilityLabel={t(`friendSharing.${f}`)}
              testID={'share-' + f}
              value={draft.includes(f)}
              disabled={saving || status === 'failed'}
              onValueChange={(v) => {
                mark('ready');
                edit(v ? [...draft, f] : draft.filter((x) => x !== f));
              }}
            />
          </View>
        ))}
        {status === 'saved' && (
          <Text accessibilityLiveRegion="polite">{t('friendSharing.saved')}</Text>
        )}
        {status === 'failed' && (
          <>
            <Text accessibilityRole="alert">{t('friendSharing.failed')}</Text>
            <Button
              variant="tertiary"
              label={t('friendSharing.reload')}
              testID="friend-reload"
              onPress={() => refresh((n) => n + 1)}
            />
          </>
        )}
        <Button
          label={t(
            saving ? 'common.saving' : status === 'failed' ? 'common.retry' : 'friendSharing.save',
          )}
          variant={dirty ? 'primary' : 'secondary'}
          disabled={!dirty || saving}
          testID="save-friend-sharing"
          onPress={() => void save()}
        />
      </Card>
      {children}
      <Card style={{ gap: space[3] }} testID="friend-shared-progress">
        <Text variant="heading" accessibilityRole="header">
          {t('friendSharing.title')}
        </Text>
        {data.date ? (
          <>
            <Text tabular>
              {new Intl.DateTimeFormat(getLocale(), {
                dateStyle: 'medium',
                timeZone: 'UTC',
              }).format(new Date(data.date + 'T12:00:00Z'))}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
              {([1, -1] as const).map((step) => (
                <Button
                  key={step}
                  fullWidth={false}
                  variant="secondary"
                  disabled={saving || dirty || offset + step < 0 || offset + step > 29}
                  label={t(step === 1 ? 'friendSharing.previous' : 'friendSharing.next')}
                  onPress={() => day(offset + step)}
                  testID={step === 1 ? 'friend-previous' : 'friend-next'}
                />
              ))}
            </View>
            {fields.map((f) =>
              f in data.progress ? (
                <View key={f}>
                  <Text variant="label">{t(`friendSharing.${f}`)}</Text>
                  <Text tabular>{detail(data.progress, f)}</Text>
                </View>
              ) : (
                <HiddenMetric
                  key={f}
                  label={t('friendSharing.hidden', { field: t(`friendSharing.${f}`) })}
                />
              ),
            )}
          </>
        ) : (
          <HiddenMetric label={t('friendSharing.empty')} />
        )}
      </Card>
    </>
  );
}
