import { dodoConfig } from '../_shared/dodo.ts';
import { billingHeaders, billingResponse, razorpayConfig } from '../_shared/razorpay.ts';
import {
  createDodoWorkoutOrder,
  razorpayWorkoutApi,
  workoutCommerceCatalog,
  workoutOrderResponse,
  workoutUuid,
  type WorkoutCommerceOrder,
} from '../_shared/workoutCommerce.ts';
import { detectBillingCountry } from '../web-billing/country.ts';

function isAllowedLocalOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname;
    return host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

export async function handleWorkoutCommerceCheckout(
  req: Request,
  dependencies: {
    config?: typeof dodoConfig;
    razorConfig?: typeof razorpayConfig;
    detectCountry?: typeof detectBillingCountry;
    catalog?: typeof workoutCommerceCatalog;
    razorpay?: typeof razorpayWorkoutApi;
    createDodo?: typeof createDodoWorkoutOrder;
  } = {},
) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: billingHeaders });
  if (req.method !== 'POST') return billingResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);

  try {
    const config = (dependencies.config ?? dodoConfig)();
    const reqOrigin = req.headers.get('origin');
    const isAllowedOrigin =
      !reqOrigin || reqOrigin === config.origin || isAllowedLocalOrigin(reqOrigin);
    if (!isAllowedOrigin) return billingResponse({ error: 'WEB_CHECKOUT_ONLY' }, 403);

    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return billingResponse({ error: 'UNAUTHENTICATED' }, 401);
    const {
      data: { user },
      error: authError,
    } = await config.admin.auth.getUser(token);
    if (authError || !user?.email) return billingResponse({ error: 'UNAUTHENTICATED' }, 401);

    const raw = await req.text();
    if (raw.length > 4000) return billingResponse({ error: 'INVALID_REQUEST' }, 400);
    const body = JSON.parse(raw);

    const { data: allowed, error: rateError } = await config.admin.rpc('check_rate_limit', {
      p_key: `workout_checkout:${user.id}`,
      p_max_requests: 30,
      p_window_seconds: 60,
    });
    if (rateError || !allowed) return billingResponse({ error: 'RATE_LIMITED' }, 429);

    if (body.action === 'status') {
      if (!workoutUuid(body.request_id)) {
        return billingResponse({ error: 'INVALID_REQUEST' }, 400);
      }
      const { data, error } = await config.admin
        .from('workout_commerce_orders')
        .select('state')
        .eq('id', body.request_id)
        .eq('user_id', user.id)
        .single();
      if (error) return billingResponse({ error: 'CHECKOUT_NOT_FOUND' }, 404);
      return billingResponse(data);
    }

    if (body.action === 'checkout' && workoutUuid(body.request_id)) {
      const { data: existing, error } = await config.admin
        .from('workout_commerce_orders')
        .select('*')
        .eq('id', body.request_id)
        .maybeSingle();
      if (error) throw error;
      if (existing) {
        if (
          existing.user_id !== user.id ||
          existing.kind !== body.kind ||
          existing.target_id !== body.target_id
        ) {
          return billingResponse({ error: 'CHECKOUT_CONFLICT' }, 409);
        }
        return workoutOrderResponse(
          existing as WorkoutCommerceOrder,
          user.email,
          existing.provider === 'razorpay'
            ? (dependencies.razorConfig ?? razorpayConfig)().keyId
            : undefined,
        );
      }
    }

    const country = await (dependencies.detectCountry ?? detectBillingCountry)(req);
    const currency: 'INR' | 'USD' =
      body.action === 'catalog' && ['INR', 'USD'].includes(body.quote_currency)
        ? body.quote_currency
        : country === 'IN'
          ? 'INR'
          : 'USD';

    const catalog = await (dependencies.catalog ?? workoutCommerceCatalog)(
      user.id,
      currency,
      config.admin,
    );

    let provider: 'dodo' | 'razorpay' = 'dodo';
    if (country === 'IN' && body.dodo_fallback !== true) {
      try {
        (dependencies.razorConfig ?? razorpayConfig)();
        provider = 'razorpay';
      } catch {
        // Dodo INR fallback
      }
    }

    if (body.action === 'catalog') {
      return billingResponse({ provider, ...catalog });
    }

    if (
      body.action !== 'checkout' ||
      !workoutUuid(body.request_id) ||
      !['rebuild_pack_3', 'program_unlock', 'companion_unlock'].includes(body.kind) ||
      typeof body.target_id !== 'string'
    ) {
      return billingResponse({ error: 'INVALID_REQUEST' }, 400);
    }

    let authoritativeAmount: number;
    let authoritativeProduct: string;
    if (body.kind === 'rebuild_pack_3') {
      authoritativeAmount = catalog.rebuild_pack.amount;
      authoritativeProduct = catalog.rebuild_pack.product_id;
    } else if (body.kind === 'companion_unlock') {
      const companion = catalog.companions?.find((c) => c.id === body.target_id);
      if (!companion) return billingResponse({ error: 'COMPANION_NOT_FOUND' }, 404);
      authoritativeAmount = companion.amount;
      authoritativeProduct = companion.product_id;
    } else {
      const program = catalog.programs.find((p) => p.id === body.target_id);
      if (!program) return billingResponse({ error: 'PROGRAM_NOT_FOUND' }, 404);
      if (program.amount === 0) {
        return billingResponse({ error: 'USE_PRO_FREE_CLAIM' }, 409);
      }
      authoritativeAmount = program.amount;
      authoritativeProduct = program.product_id;
    }

    if (authoritativeAmount !== body.amount || currency !== body.currency) {
      return billingResponse({ error: 'PRICE_CHANGED' }, 409);
    }

    // Prevent double-charging users who already own this program or companion.
    if (body.kind === 'companion_unlock') {
      const { data: ownedCompanion } = await config.admin
        .from('user_companion_unlocks')
        .select('id')
        .eq('user_id', user.id)
        .eq('companion_id', body.target_id)
        .is('revoked_at', null)
        .maybeSingle();
      if (ownedCompanion) return billingResponse({ error: 'ALREADY_OWNED' }, 409);
    } else if (body.kind === 'program_unlock') {
      const { data: ownedProgram } = await config.admin
        .from('user_program_unlocks')
        .select('id')
        .eq('user_id', user.id)
        .eq('program_id', body.target_id)
        .is('revoked_at', null)
        .maybeSingle();
      if (ownedProgram) return billingResponse({ error: 'ALREADY_OWNED' }, 409);
    }

    const { data: reservation, error: resError } = await config.admin.rpc(
      'reserve_workout_commerce_checkout',
      {
        p_id: body.request_id,
        p_user: user.id,
        p_kind: body.kind,
        p_target: body.target_id,
        p_provider: provider,
        p_product: authoritativeProduct,
        p_currency: currency,
        p_amount: authoritativeAmount,
      },
    );
    if (resError) throw resError;

    const order = reservation.order as WorkoutCommerceOrder;
    const rpKeyId =
      provider === 'razorpay' ? (dependencies.razorConfig ?? razorpayConfig)().keyId : undefined;
    if (!reservation.fresh) return workoutOrderResponse(order, user.email, rpKeyId);

    if (provider === 'razorpay') {
      const rpOrder = await (dependencies.razorpay ?? razorpayWorkoutApi)('/orders', {
        amount: authoritativeAmount,
        currency,
        receipt: order.id,
        notes: { workout_order_id: order.id, kind: order.kind, target_id: order.target_id },
      });
      if (
        typeof rpOrder.id !== 'string' ||
        rpOrder.amount !== authoritativeAmount ||
        rpOrder.currency !== currency
      ) {
        throw new Error('INVALID_RAZORPAY_ORDER');
      }
      const saved = await config.admin
        .from('workout_commerce_orders')
        .update({ provider_ref: rpOrder.id, state: 'ready' })
        .eq('id', order.id);
      if (saved.error) throw saved.error;
      return workoutOrderResponse({ ...order, provider_ref: rpOrder.id }, user.email, rpKeyId);
    }

    return await (dependencies.createDodo ?? createDodoWorkoutOrder)(order, user.email, config);
  } catch {
    return billingResponse({ error: 'WORKOUT_CHECKOUT_UNAVAILABLE' }, 503);
  }
}

if (import.meta.main) {
  Deno.serve((req) => handleWorkoutCommerceCheckout(req));
}
