import React, { useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Modal, Platform, ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Text, space, useTheme } from '@calipartner/ui';
import { Switch } from '@calipartner/ui/v1';
import type { IndividualProgressData } from '@calipartner/core';
import { t, getLocale } from '@/i18n';
import { ModalNavigation } from '@/components/ModalNavigation';
import { progressCard } from './progressCard';

export function WeeklySummaryModal({
  data,
  onClose,
}: {
  data: IndividualProgressData;
  onClose: () => void;
}) {
  const [include, setInclude] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyOnly =
    Platform.OS === 'web' &&
    typeof (globalThis as { navigator?: { share?: unknown } }).navigator?.share !== 'function';
  const [error, setError] = useState(false);
  const { colors, reduceMotion } = useTheme();
  const card = progressCard(data, include, getLocale());
  const share = async () => {
    setError(false);
    try {
      if (copyOnly) {
        if (!(await Clipboard.setStringAsync(card.join('\n')))) throw Error('COPY_FAILED');
        setCopied(true);
        return;
      }
      await Share.share({ message: card.join('\n') });
    } catch {
      setError(true);
    }
  };
  return (
    <Modal
      visible
      onRequestClose={onClose}
      animationType={reduceMotion ? 'none' : 'slide'}
      testID="weekly-summary-modal"
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg0 }}>
        <ScrollView contentContainerStyle={{ padding: space[4], gap: space[4] }}>
          <ModalNavigation onClose={onClose} closeTestID="weekly-summary-modal-close" />
          <Text variant="title1" accessibilityRole="header">
            {t('progressExtras.title')}
          </Text>
          <Card style={{ gap: space[2] }} testID="weekly-summary-modal-paragraph">
            {card.map((line, i) =>
              line ? (
                <Text
                  key={i}
                  variant={i === 2 ? 'title1' : i === 0 ? 'heading' : 'body'}
                  color={i === 2 ? colors.apricot : colors.textHi}
                  tabular
                >
                  {line}
                </Text>
              ) : null,
            )}
          </Card>
          {data.weight.total_change_kg != null && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              <Text style={{ flex: 1 }}>{t('progressExtras.include')}</Text>
              <Switch
                testID="weekly-summary-modal-weight-toggle"
                accessibilityLabel={t('progressExtras.include')}
                value={include}
                onValueChange={(value) => {
                  setCopied(false);
                  setInclude(value);
                }}
              />
            </View>
          )}
          <Text variant="bodyS">{t('progressExtras.hint')}</Text>
          {error && <Text accessibilityRole="alert">{t('progressExtras.failed')}</Text>}
          <Button
            label={t(
              copyOnly
                ? copied
                  ? 'progressExtras.copied'
                  : 'progressExtras.copy'
                : 'progressExtras.share',
            )}
            onPress={() => void share()}
            testID="weekly-summary-modal-share-btn"
          />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
