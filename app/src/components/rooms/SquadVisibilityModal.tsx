import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View, Switch } from 'react-native';
import { Button, Sheet, Text } from '@calipartner/ui';
import { Text as Label, colors, space, layout, borders } from '@calipartner/ui/v1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import {
  getPartnerPrivacySettings,
  PARTNER_PRIVACY_KEYS,
  setPartnerPrivacySettings,
  type PartnerPrivacySettings,
} from '@/services/partnerProfileService';
import {
  getSquadVisibility,
  setSquadVisibility,
  type SquadVisibility,
} from '@/services/squadService';
import { t } from '@/i18n';
import { useSquadStyles } from './SquadViews';

export function SquadVisibilityModal({
  visible,
  roomId,
  onClose,
}: {
  visible: boolean;
  roomId: string;
  onClose: () => void;
}) {
  const styles = useSquadStyles();

  useBrowserModalBack(visible, onClose);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      snapPoint="tall"
      accessibilityLabel={t('rooms.privacyModal.title')}
      testID="squad-visibility-modal"
    >
      <ScrollView contentContainerStyle={styles.content}>
        <Button
          variant="tertiary"
          label={t('squadDesign.close')}
          onPress={onClose}
          style={{ alignSelf: 'flex-end' }}
        />
        <Text variant="title1">{t('rooms.privacyModal.title')}</Text>
        <SquadVisibilityControls key={roomId} visible={visible} roomId={roomId} />
      </ScrollView>
    </Sheet>
  );
}

export function SquadVisibilityControls({
  roomId,
  visible = true,
}: {
  roomId: string;
  visible?: boolean;
}) {
  const scope = roomId + String(visible);
  const active = useRef(scope);
  active.current = scope;
  const pending = useRef(false);
  const [settings, setSettings] = useState<SquadVisibility | null>(null),
    [partnerSettings, setPartnerSettings] = useState<PartnerPrivacySettings | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    let current = true;
    if (!visible) return;
    pending.current = false;
    setSaving(false);
    setLoading(true);
    setSettings(null);
    setPartnerSettings(null);
    setError(false);
    void getPartnerPrivacySettings(roomId)
      .then((data) => {
        if (!current) return;
        setPartnerSettings(data);
        setSettings({ share_weight: data.share_weight, share_height: data.share_height });
      })
      .catch(async () => {
        // Fallback to legacy height/weight RPC if new migration is not yet applied live.
        try {
          const legacy = await getSquadVisibility(roomId);
          if (current) setSettings(legacy);
        } catch {
          if (current) setError(true);
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [visible, roomId, retry]);
  const change = async (next: SquadVisibility) => {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError(false);
    try {
      const saved = await setSquadVisibility(roomId, next);
      if (active.current === scope) {
        setSettings(saved);
        setPartnerSettings((prev) => (prev ? { ...prev, ...saved } : prev));
      }
    } catch {
      if (active.current === scope) setError(true);
    } finally {
      if (active.current === scope) {
        pending.current = false;
        setSaving(false);
      }
    }
  };
  const changePartnerSetting = async (key: keyof PartnerPrivacySettings, value: boolean) => {
    if (pending.current || !partnerSettings) return;
    pending.current = true;
    setSaving(true);
    setError(false);
    try {
      const saved = await setPartnerPrivacySettings(roomId, { [key]: value });
      if (active.current === scope) {
        setPartnerSettings(saved);
        setSettings({ share_weight: saved.share_weight, share_height: saved.share_height });
      }
    } catch {
      if (active.current === scope) setError(true);
    } finally {
      if (active.current === scope) {
        pending.current = false;
        setSaving(false);
      }
    }
  };
  return (
    <>
      {loading ? <Text>{t('common.loading')}</Text> : null}
      {error ? (
        <>
          <Text accessibilityRole="alert">{t('common.errorBody')}</Text>
          <Button
            variant="secondary"
            label={t('common.retry')}
            onPress={() => setRetry((n) => n + 1)}
            testID="retry-squad-visibility"
          />
        </>
      ) : null}
      {settings && (
        <>
          {(['weight', 'height'] as const).map((field) => {
            const key = ('share_' + field) as 'share_weight' | 'share_height';
            const title = t(field === 'weight' ? 'people.weight' : 'people.height');
            return (
              <View
                key={field}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  minHeight: layout.minTouchTarget,
                  gap: space.md,
                  borderTopWidth: borders.width,
                  borderTopColor: colors.hairline,
                }}
              >
                <Label variant="body" color="textHi" style={{ flex: 1 }}>
                  {title}
                </Label>
                <Switch
                  value={settings[key]}
                  disabled={saving}
                  accessibilityLabel={title}
                  accessibilityState={{ checked: settings[key], disabled: saving }}
                  testID={'squad-share-' + field}
                  trackColor={{ false: colors.hairlineLit, true: colors.apricot }}
                  thumbColor={settings[key] ? colors.onBrand : colors.textHi}
                  onValueChange={(value) => void change({ ...settings, [key]: value })}
                />
              </View>
            );
          })}
          {partnerSettings
            ? PARTNER_PRIVACY_KEYS.map((item) => (
                <View
                  key={item.key}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    minHeight: layout.minTouchTarget + 12,
                    paddingVertical: space.xs,
                    gap: space.md,
                    borderTopWidth: borders.width,
                    borderTopColor: colors.hairline,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Label variant="body" color="textHi">
                      {item.label}
                    </Label>
                    <Label variant="micro" color="textLo">
                      {item.description}
                    </Label>
                  </View>
                  <Switch
                    value={partnerSettings[item.key]}
                    disabled={saving}
                    accessibilityLabel={item.label}
                    accessibilityState={{ checked: partnerSettings[item.key], disabled: saving }}
                    testID={'squad-privacy-' + item.key}
                    trackColor={{ false: colors.hairlineLit, true: colors.apricot }}
                    thumbColor={partnerSettings[item.key] ? colors.onBrand : colors.textHi}
                    onValueChange={(value) => void changePartnerSetting(item.key, value)}
                  />
                </View>
              ))
            : null}
        </>
      )}
    </>
  );
}
