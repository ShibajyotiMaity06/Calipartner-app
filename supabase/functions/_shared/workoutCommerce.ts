import { REBUILD_PACK_OFFER, calculateProgramPriceMinor } from '@calipartner/core';
import { dodoConfig } from './dodo.ts';
import { billingResponse, razorpayConfig } from './razorpay.ts';

export const workoutUuid = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);

export type WorkoutCommerceOrder = {
  id: string;
  user_id: string;
  kind: 'rebuild_pack_3' | 'program_unlock' | 'companion_unlock';
  target_id: string;
  provider: 'dodo' | 'razorpay' | 'apple_iap' | 'google_play';
  product_id: string | null;
  currency: 'INR' | 'USD';
  amount: number;
  provider_ref: string | null;
  checkout_url: string | null;
  state: string;
};

export async function isActiveProUser(
  admin: ReturnType<typeof dodoConfig>['admin'],
  userId: string,
): Promise<boolean> {
  const { data: ent } = await admin
    .from('entitlements')
    .select('tier, status, period_end')
    .eq('user_id', userId)
    .maybeSingle();

  if (!ent || ent.tier !== 'pro') return false;
  if (!['active', 'paid', 'grace'].includes(ent.status)) return false;
  if (ent.period_end && new Date(ent.period_end).getTime() <= Date.now()) return false;
  return true;
}

export async function workoutCommerceCatalog(
  userId: string,
  currency: 'INR' | 'USD',
  admin: ReturnType<typeof dodoConfig>['admin'],
) {
  const [isPro, proFreeRow, programsRes] = await Promise.all([
    isActiveProUser(admin, userId),
    admin
      .from('user_program_unlocks')
      .select('id')
      .eq('user_id', userId)
      .eq('source', 'pro_free')
      .is('revoked_at', null)
      .limit(1)
      .maybeSingle(),
    admin
      .from('workout_programs')
      .select('id, title, price_inr, price_usd, pro_discount_pct, store_product_id')
      .eq('is_active', true)
      .order('sort_order'),
  ]);

  if (programsRes.error) throw programsRes.error;
  const freeProgramAvailable = isPro && !proFreeRow.data;

  const rebuildAmount =
    currency === 'INR' ? REBUILD_PACK_OFFER.priceInrMinor : REBUILD_PACK_OFFER.priceUsdMinor;

  const programs = (programsRes.data ?? []).map((p) => {
    const baseAmount = currency === 'INR' ? Number(p.price_inr) : Number(p.price_usd);
    const effectiveAmount = calculateProgramPriceMinor(
      baseAmount,
      isPro,
      Number(p.pro_discount_pct ?? 30),
      freeProgramAvailable,
    );
    return {
      id: p.id as string,
      title: p.title as string,
      currency,
      base_amount: baseAmount,
      amount: effectiveAmount,
      pro_free_eligible: freeProgramAvailable,
      pro_discount_pct: Number(p.pro_discount_pct ?? 30),
      product_id: (p.store_product_id as string | null) ?? `program_${p.id}`,
    };
  });

  const companionAmount = currency === 'INR' ? 19900 : 400;
  const companions = [
    {
      id: 'marlo',
      title: 'Marlo',
      currency,
      amount: companionAmount,
      product_id: 'companion_marlo',
    },
    {
      id: 'bean',
      title: 'Bean',
      currency,
      amount: companionAmount,
      product_id: 'companion_bean',
    },
  ];

  return {
    currency,
    is_pro: isPro,
    free_program_available: freeProgramAvailable,
    rebuild_pack: {
      id: REBUILD_PACK_OFFER.id,
      count: REBUILD_PACK_OFFER.rebuildsCount,
      currency,
      amount: rebuildAmount,
      product_id: REBUILD_PACK_OFFER.storeProductId,
    },
    programs,
    companions,
  };
}

export async function workoutOrderResponse(
  order: WorkoutCommerceOrder,
  email: string,
  razorpayKeyId?: string,
) {
  if (order.state === 'paid' || order.state === 'refunded') {
    return billingResponse({ state: order.state });
  }
  if (!order.provider_ref) return billingResponse({ error: 'WORKOUT_CHECKOUT_PENDING' }, 409);
  return order.provider === 'dodo'
    ? billingResponse({
        provider: 'dodo',
        checkout_url: order.checkout_url,
        request_id: order.id,
      })
    : billingResponse({
        provider: 'razorpay',
        order_id: order.provider_ref,
        key_id: razorpayKeyId ?? razorpayConfig().keyId,
        request_id: order.id,
        amount: order.amount,
        currency: order.currency,
        email,
      });
}

export async function createDodoWorkoutOrder(
  order: WorkoutCommerceOrder,
  email: string,
  config = dodoConfig(),
) {
  const envKey =
    order.kind === 'companion_unlock'
      ? `DODO_COMPANION_PRODUCTS_${order.currency}_JSON`
      : `DODO_WORKOUT_PRODUCTS_${order.currency}_JSON`;
  const mapping = JSON.parse(Deno.env.get(envKey) ?? '{}') as Record<string, string>;
  const fallbackMapping =
    order.kind === 'companion_unlock'
      ? (JSON.parse(Deno.env.get(`DODO_WORKOUT_PRODUCTS_${order.currency}_JSON`) ?? '{}') as Record<
          string,
          string
        >)
      : {};
  const dodoProductId =
    mapping[order.target_id] ??
    mapping[order.kind] ??
    fallbackMapping[order.target_id] ??
    fallbackMapping[order.kind];
  if (!dodoProductId || !dodoProductId.startsWith('pdt_')) {
    throw new Error('DODO_WORKOUT_PRODUCTS_NOT_CONFIGURED');
  }

  const returnQuery =
    order.kind === 'companion_unlock'
      ? `companions?companion_checkout=${order.id}`
      : `today?workout_checkout=${order.id}`;

  const session = await config.dodo.checkoutSessions.create(
    {
      product_cart: [{ product_id: dodoProductId, quantity: 1 }],
      customer: { email },
      billing_currency: order.currency,
      minimal_address: true,
      feature_flags: { allow_currency_selection: false, redirect_immediately: true },
      metadata: { workout_order_id: order.id },
      return_url: `${config.origin}/${returnQuery}`,
      cancel_url: `${config.origin}/${returnQuery}&cancelled=1`,
    },
    { maxRetries: 0 },
  );

  if (!session.checkout_url) throw new Error('WORKOUT_CHECKOUT_UNAVAILABLE');
  const url = new URL(session.checkout_url);
  if (
    url.protocol !== 'https:' ||
    !['checkout.dodopayments.com', 'test.checkout.dodopayments.com'].includes(url.hostname)
  ) {
    throw new Error('INVALID_CHECKOUT_URL');
  }

  const { error } = await config.admin
    .from('workout_commerce_orders')
    .update({
      provider: 'dodo',
      product_id: dodoProductId,
      provider_ref: session.session_id,
      checkout_url: url.href,
      state: 'ready',
    })
    .eq('id', order.id)
    .eq('state', 'pending');
  if (error) throw error;

  return workoutOrderResponse(
    {
      ...order,
      provider: 'dodo',
      product_id: dodoProductId,
      provider_ref: session.session_id,
      checkout_url: url.href,
    },
    email,
  );
}

export async function razorpayWorkoutApi(path: string, body?: unknown) {
  if (!/^\/orders(?:\/[A-Za-z0-9_]+(?:\/payments)?)?$/.test(path)) {
    throw new Error('INVALID_PROVIDER_PATH');
  }
  const { keyId, keySecret } = razorpayConfig();
  const result = await fetch('https://api.razorpay.com/v1' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: 'Basic ' + btoa(keyId + ':' + keySecret),
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(15000),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!result.ok) throw new Error('RAZORPAY_UNAVAILABLE');
  return await result.json();
}

export async function applyDodoWorkoutCommerce(
  paymentId: string,
  refund: boolean,
  config = dodoConfig(),
) {
  const payment = await config.dodo.payments.retrieve(paymentId);
  const orderId = payment.metadata?.workout_order_id;
  if (!orderId) return false;
  if (!workoutUuid(orderId)) throw new Error('INVALID_WORKOUT_ORDER');

  const { data: order, error } = await config.admin
    .from('workout_commerce_orders')
    .select('*')
    .eq('id', orderId)
    .single();
  if (error || !order || order.provider !== 'dodo') {
    throw new Error('WORKOUT_ORDER_NOT_READY');
  }

  const cart = Array.isArray(payment.product_cart) ? payment.product_cart : [];
  const productMatches =
    !cart.length ||
    cart.some(
      (item: { product_id?: string; quantity?: number }) =>
        item.product_id === order.product_id && (item.quantity ?? 1) === 1,
    );
  if (
    payment.subscription_id ||
    payment.checkout_session_id !== order.provider_ref ||
    payment.currency !== order.currency ||
    payment.total_amount < order.amount ||
    !productMatches ||
    (!refund && payment.status !== 'succeeded')
  ) {
    throw new Error('INVALID_WORKOUT_PAYMENT');
  }

  const result = await config.admin.rpc('apply_workout_commerce_event', {
    p_id: order.id,
    p_provider: 'dodo',
    p_ref: order.provider_ref,
    p_payment: paymentId,
    p_refund: refund,
  });
  if (result.error) throw result.error;
  return true;
}

export async function applyRazorpayWorkoutCommerce(
  payment: Record<string, unknown>,
  refund: boolean,
  config = razorpayConfig(),
) {
  const notes = payment.notes as Record<string, unknown> | undefined;
  if (!notes?.workout_order_id || typeof payment.order_id !== 'string') return false;

  const { data: order, error } = await config.admin
    .from('workout_commerce_orders')
    .select('*')
    .eq('provider', 'razorpay')
    .eq('provider_ref', payment.order_id)
    .maybeSingle();
  if (error) throw error;
  if (!order) return false;

  if (refund) {
    const refunded = Number(payment.amount_refunded ?? payment.amount ?? 0);
    if (refunded < order.amount) return true;
  }

  if (
    payment.currency !== order.currency ||
    payment.amount !== order.amount ||
    typeof payment.id !== 'string' ||
    (!refund && (payment.status !== 'captured' || payment.captured !== true))
  ) {
    throw new Error('INVALID_WORKOUT_PAYMENT');
  }

  const result = await config.admin.rpc('apply_workout_commerce_event', {
    p_id: order.id,
    p_provider: 'razorpay',
    p_ref: order.provider_ref,
    p_payment: payment.id,
    p_refund: refund,
  });
  if (result.error) throw result.error;
  return true;
}
