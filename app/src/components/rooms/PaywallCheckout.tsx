import {
  CHECKOUT_MONTHS,
  CHECKOUT_DURATIONS,
  PRICING_PLANS,
  subscriptionTerm,
  type CheckoutDuration,
  type DodoCatalogProduct,
} from '@calipartner/core';
import type { PurchasesPackage } from 'react-native-purchases';
import { getLocale, t } from '@/i18n';

export const MAIN_PAYWALL_DURATIONS: CheckoutDuration[] = ['annual', 'semiannual'];

export const PRO_BENEFITS = [
  'proPlan.rooms',
  'proPlan.coach',
  'proPlan.scans',
  'proPlan.finder',
  'proPlan.photos',
  'proPlan.trackers',
] as const;

export function checkoutPrice(
  tier: 'plus' | 'pro',
  duration: CheckoutDuration | 'monthly',
  webProduct?: DodoCatalogProduct,
  nativePackage?: PurchasesPackage | null,
) {
  const product = nativePackage?.product;
  const currency = webProduct?.currency ?? product?.currencyCode;
  const amount = webProduct?.amount ?? product?.price;

  const fallbackCurrency =
    getLocale().startsWith('en-IN') || getLocale().startsWith('hi') ? 'INR' : 'INR';
  const getApproved = (cur: 'INR' | 'USD') =>
    duration === 'monthly'
      ? {
          amount: PRICING_PLANS[tier][cur === 'USD' ? 'usd' : 'inr'].rawMonthly,
          monthlyEquivalent: PRICING_PLANS[tier][cur === 'USD' ? 'usd' : 'inr'].rawMonthly,
        }
      : subscriptionTerm(tier, cur, duration);
  const approvedFallback = getApproved(fallbackCurrency);
  const resolvedCurrency = currency ?? fallbackCurrency;
  const resolvedAmount =
    Number.isFinite(amount) && amount! > 0 ? amount! : approvedFallback?.amount;

  if (!resolvedCurrency || !Number.isFinite(resolvedAmount) || resolvedAmount <= 0) return null;
  const locale =
    resolvedCurrency === 'INR' ? 'en-IN' : resolvedCurrency === 'USD' ? 'en-US' : getLocale();
  const format = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: resolvedCurrency,
      ...(resolvedCurrency === 'INR' ? { maximumFractionDigits: 0 } : {}),
    }).format(value);
  const approved =
    resolvedCurrency === 'INR' || resolvedCurrency === 'USD' ? getApproved(resolvedCurrency) : null;
  if (approved && resolvedAmount !== approved.amount) return null;
  const months = duration === 'monthly' ? 1 : CHECKOUT_MONTHS[duration];
  const equivalent = approved?.monthlyEquivalent ?? resolvedAmount / months;
  return {
    total: product?.priceString ?? format(resolvedAmount),
    equivalent: t('releaseUpdate.equivalent', { amount: format(equivalent) }),
  };
}
