import assert from 'node:assert/strict';
import { handleWorkoutCommerceCheckout } from './index.ts';
import {
  applyDodoWorkoutCommerce,
  applyRazorpayWorkoutCommerce,
} from '../_shared/workoutCommerce.ts';

Deno.test(
  'workout commerce enforces auth, authoritative pricing, and verified settlement',
  async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const orderId = '22222222-2222-4222-8222-222222222222';
    const orders = new Map<string, Record<string, unknown>>();
    const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];

    const mockAdmin = {
      auth: {
        getUser: async (token: string) =>
          token === 'valid'
            ? { data: { user: { id: userId, email: 'priya@test.local' } }, error: null }
            : { data: { user: null }, error: { message: 'invalid' } },
      },
      rpc: async (name: string, args: Record<string, unknown>) => {
        rpcCalls.push({ name, args });
        if (name === 'check_rate_limit') return { data: true, error: null };
        if (name === 'reserve_workout_commerce_checkout') {
          if (orders.has(String(args.p_id))) {
            return { data: { fresh: false, order: orders.get(String(args.p_id)) }, error: null };
          }
          const row = {
            id: args.p_id,
            user_id: args.p_user,
            kind: args.p_kind,
            target_id: args.p_target,
            provider: args.p_provider,
            product_id: args.p_product,
            currency: args.p_currency,
            amount: args.p_amount,
            provider_ref: null,
            checkout_url: null,
            state: 'pending',
          };
          orders.set(String(args.p_id), row);
          return { data: { fresh: true, order: row }, error: null };
        }
        if (name === 'apply_workout_commerce_event') {
          const row = orders.get(String(args.p_id));
          if (row) {
            row.state = args.p_refund ? 'refunded' : 'paid';
            row.payment_id = args.p_payment;
          }
          return { data: null, error: null };
        }
        return { data: null, error: null };
      },
      from: (table: string) => {
        const state: Record<string, unknown> = {};
        const q = {
          select: () => q,
          eq: (col: string, val: unknown) => {
            state[col] = val;
            return q;
          },
          update: (patch: Record<string, unknown>) => ({
            eq: (col: string, val: unknown) => {
              const target = orders.get(String(val));
              if (target && col === 'id') Object.assign(target, patch);
              return Promise.resolve({ error: null });
            },
          }),
          single: async () => {
            if (table === 'workout_commerce_orders') {
              const found = orders.get(String(state.id));
              return found
                ? { data: found, error: null }
                : { data: null, error: { message: '404' } };
            }
            return { data: null, error: null };
          },
          maybeSingle: async () => {
            if (table === 'workout_commerce_orders') {
              if (state.id) return { data: orders.get(String(state.id)) ?? null, error: null };
              const byRef = Array.from(orders.values()).find(
                (o) => o.provider === state.provider && o.provider_ref === state.provider_ref,
              );
              return { data: byRef ?? null, error: null };
            }
            return { data: null, error: null };
          },
        };
        return q;
      },
    };

    const baseConfig = () =>
      ({
        origin: 'https://calipartner.site',
        admin: mockAdmin,
        dodo: {
          payments: {
            retrieve: async (paymentId: string) => ({
              id: paymentId,
              checkout_session_id: 'cs_w1',
              currency: 'USD',
              total_amount: 299,
              status: 'succeeded',
              subscription_id: null,
              metadata: { workout_order_id: orderId },
            }),
          },
        },
        products: {},
        globalProducts: null,
      }) as unknown as ReturnType<typeof import('../_shared/dodo.ts').dodoConfig>;

    const deps = {
      config: baseConfig,
      razorConfig: () =>
        ({
          keyId: 'rzp_test_123456',
          keySecret: 'secret',
          webhookSecret: 'whsec',
          plans: {},
          origin: 'https://calipartner.site',
          admin: mockAdmin,
        }) as unknown as ReturnType<typeof import('../_shared/razorpay.ts').razorpayConfig>,
      detectCountry: async () => 'IN' as const,
      catalog: async () => ({
        currency: 'INR' as const,
        is_pro: true,
        free_program_available: false,
        rebuild_pack: {
          id: 'rebuild_pack_3' as const,
          count: 3 as const,
          currency: 'INR' as const,
          amount: 19900 as const,
          product_id: 'workout_rebuild_pack_3' as const,
        },
        programs: [
          {
            id: 'abs-8w',
            title: '6-pack abs in 8 weeks',
            currency: 'INR' as const,
            base_amount: 19900,
            amount: 13930,
            pro_free_eligible: false,
            pro_discount_pct: 30,
            product_id: 'program_abs_8w',
          },
        ],
        companions: [
          {
            id: 'marlo' as const,
            title: 'Marlo',
            currency: 'INR' as const,
            amount: 19900 as const,
            product_id: 'companion_marlo' as const,
          },
          {
            id: 'bean' as const,
            title: 'Bean',
            currency: 'INR' as const,
            amount: 19900 as const,
            product_id: 'companion_bean' as const,
          },
        ],
      }),
      razorpay: async () => ({ id: 'order_rp_1', amount: 13930, currency: 'INR' }),
    };

    // Unauthenticated blocked
    const unauthRes = await handleWorkoutCommerceCheckout(
      new Request('https://fixture/fn', {
        method: 'POST',
        headers: { origin: 'https://calipartner.site' },
        body: JSON.stringify({ action: 'catalog' }),
      }),
      deps,
    );
    assert.equal(unauthRes.status, 401);

    // Tampered client price blocked (attempts 100 paise instead of discounted 13930 paise)
    const tamperRes = await handleWorkoutCommerceCheckout(
      new Request('https://fixture/fn', {
        method: 'POST',
        headers: { origin: 'https://calipartner.site', authorization: 'Bearer valid' },
        body: JSON.stringify({
          action: 'checkout',
          request_id: orderId,
          kind: 'program_unlock',
          target_id: 'abs-8w',
          currency: 'INR',
          amount: 100,
        }),
      }),
      deps,
    );
    assert.equal(tamperRes.status, 409);

    // Valid checkout reserves & creates Razorpay order
    const okRes = await handleWorkoutCommerceCheckout(
      new Request('https://fixture/fn', {
        method: 'POST',
        headers: { origin: 'https://calipartner.site', authorization: 'Bearer valid' },
        body: JSON.stringify({
          action: 'checkout',
          request_id: orderId,
          kind: 'program_unlock',
          target_id: 'abs-8w',
          currency: 'INR',
          amount: 13930,
        }),
      }),
      deps,
    );
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.provider, 'razorpay');
    assert.equal(okBody.order_id, 'order_rp_1');

    // Webhook applies settlement idempotently
    const settled = await applyRazorpayWorkoutCommerce(
      {
        id: 'pay_rp_1',
        order_id: 'order_rp_1',
        amount: 13930,
        currency: 'INR',
        status: 'captured',
        captured: true,
        notes: { workout_order_id: orderId },
      },
      false,
      deps.razorConfig(),
    );
    assert.equal(settled, true);
    assert.equal(orders.get(orderId)?.state, 'paid');

    // Dodo unrelated payment safely ignored without throwing
    const ignoredDodo = await applyDodoWorkoutCommerce('pay_other', false, {
      ...baseConfig(),
      dodo: {
        payments: {
          retrieve: async () => ({ metadata: {} }),
        },
      } as unknown as ReturnType<typeof import('../_shared/dodo.ts').dodoConfig>['dodo'],
    });
    assert.equal(ignoredDodo, false);
    assert.ok(rpcCalls.some((c) => c.name === 'apply_workout_commerce_event'));
  },
);
