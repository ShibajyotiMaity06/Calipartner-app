import type { Entitlement } from '@calipartner/core';
import { getLocale, t } from '@/i18n';

export function planLabels(entitlement: Entitlement | null | undefined) {
  if (!entitlement) return { title: t('youV1.freePlanName'), subtitle: t('youV1.freePlanSummary') };
  const trial = entitlement.status === 'trial';
  const product = (
    entitlement.period ||
    entitlement.store_product_id ||
    entitlement.plan ||
    ''
  ).toLowerCase();
  const title = trial
    ? t('youV1.trialTitle')
    : entitlement.tier === 'plus'
      ? t('youV1.plusTitle')
      : /semiannual|six_month|6_month/.test(product)
        ? t('youV1.proSemiannualTitle')
        : /quarter|three_month|3_month/.test(product)
          ? t('youV1.proQuarterlyTitle')
          : /annual|year/.test(product)
            ? t('youV1.proYearlyTitle')
            : product.includes('month')
              ? t('youV1.proMonthlyTitle')
              : t('youV1.proBadge');

  const end = new Date(entitlement.period_end ?? '');
  if (Number.isNaN(end.getTime())) return { title, subtitle: t('youV1.activeSubscription') };
  const date = end.toLocaleDateString(getLocale() === 'hi' ? 'en-IN' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const subtitle = t(
    trial
      ? 'youV1.trialEndsOn'
      : entitlement.cancel_at_period_end ||
          entitlement.status === 'grace' ||
          entitlement.source === 'none'
        ? 'youV1.accessUntil'
        : 'youV1.renewsOn',
    { date },
  );
  return { title, subtitle };
}
