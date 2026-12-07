import {
  handleSendPush,
  canDeliverChatPush,
  buildNotificationEmail,
  type SendPushDeps,
} from './index.ts';

Deno.test(
  'chat previews recheck recipient membership and message privacy without a paid entitlement',
  async () => {
    for (const [allowed, error, expected] of [
      [false, null, false],
      [true, null, true],
      [null, 'unavailable', false],
    ]) {
      const admin = {
        rpc: (
          name: string,
          args: { p_user_id: string; p_room_id: string; p_message_id: string },
        ) => {
          equal(name, 'can_deliver_squad_chat_push');
          equal(args.p_user_id, 'verified-recipient');
          equal(args.p_room_id, 'room');
          equal(args.p_message_id, 'message');
          return Promise.resolve({ data: allowed, error });
        },
      } as unknown as Parameters<typeof canDeliverChatPush>[0];
      equal(await canDeliverChatPush(admin, 'verified-recipient', 'room', 'message'), expected);
    }
  },
);

async function withTestEnvironment(work: () => Promise<void>) {
  const originalKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const originalFirebase = Deno.env.get('FIREBASE_SERVICE_ACCOUNT');
  const originalWorkerSecret = Deno.env.get('PUSH_WORKER_SECRET');
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test-worker-secret');
  Deno.env.delete('FIREBASE_SERVICE_ACCOUNT');
  Deno.env.delete('PUSH_WORKER_SECRET');
  try {
    await work();
  } finally {
    if (originalKey === undefined) Deno.env.delete('SUPABASE_SERVICE_ROLE_KEY');
    else Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', originalKey);
    if (originalFirebase === undefined) Deno.env.delete('FIREBASE_SERVICE_ACCOUNT');
    else Deno.env.set('FIREBASE_SERVICE_ACCOUNT', originalFirebase);
    if (originalWorkerSecret === undefined) Deno.env.delete('PUSH_WORKER_SECRET');
    else Deno.env.set('PUSH_WORKER_SECRET', originalWorkerSecret);
  }
}
function equal(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error(`Expected ${expected}; received ${actual}`);
}
async function signedRequest(body: string, timestamp = String(Math.floor(Date.now() / 1000))) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode('scoped-worker-credential'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = Array.from(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${body}`))),
  )
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
  return new Request('https://example.com/send-push', {
    method: 'POST',
    body,
    headers: { 'x-push-worker-timestamp': timestamp, 'x-push-worker-signature': signature },
  });
}
Deno.test(
  'scheduled requests authenticate with an expiring signature instead of the long-lived key',
  () =>
    withTestEnvironment(async () => {
      Deno.env.set('PUSH_WORKER_SECRET', 'scoped-worker-credential');
      const request = await signedRequest('{"limit":50}');
      equal(request.headers.has('x-push-worker-secret'), false);
      equal((await handleSendPush(request)).status, 503);
    }),
);
Deno.test('scheduled request signatures reject expired, future, forged and tampered payloads', () =>
  withTestEnvironment(async () => {
    Deno.env.set('PUSH_WORKER_SECRET', 'scoped-worker-credential');
    const now = Math.floor(Date.now() / 1000);
    for (const timestamp of [String(now - 120), String(now + 120)]) {
      equal((await handleSendPush(await signedRequest('{"limit":50}', timestamp))).status, 401);
    }
    const request = await signedRequest('{"limit":50}');
    equal((await handleSendPush(new Request(request, { body: '{"limit":100}' }))).status, 401);
    const forged = await signedRequest('{"limit":50}');
    forged.headers.set('x-push-worker-signature', '0'.repeat(64));
    equal((await handleSendPush(forged)).status, 401);
  }),
);
Deno.test('push worker rejects unauthenticated and ordinary user calls before processing', () =>
  withTestEnvironment(async () => {
    for (const headers of [
      new Headers(),
      new Headers({ authorization: 'Bearer ordinary-user-token' }),
    ]) {
      const response = await handleSendPush(
        new Request('https://example.com/send-push', { method: 'POST', headers }),
      );
      equal(response.status, 401);
      equal((await response.json()).error, 'NOT_AUTHORIZED');
    }
  }),
);
Deno.test(
  'hosted workers accept the scoped credential without a service-role Authorization header',
  () =>
    withTestEnvironment(async () => {
      Deno.env.set('PUSH_WORKER_SECRET', 'scoped-worker-credential');
      const response = await handleSendPush(
        new Request('https://example.com/send-push', {
          method: 'POST',
          headers: { 'x-push-worker-secret': 'scoped-worker-credential' },
        }),
      );
      equal(response.status, 503);
      equal((await response.json()).error, 'FIREBASE_NOT_CONFIGURED');
    }),
);
Deno.test(
  'configured scoped credentials reject incorrect keys and the legacy bearer fallback',
  () =>
    withTestEnvironment(async () => {
      Deno.env.set('PUSH_WORKER_SECRET', 'scoped-worker-credential');
      for (const headers of [
        new Headers({ 'x-push-worker-secret': 'wrong-key' }),
        new Headers({ authorization: 'Bearer test-worker-secret' }),
      ]) {
        const response = await handleSendPush(
          new Request('https://example.com/send-push', { method: 'POST', headers }),
        );
        equal(response.status, 401);
      }
    }),
);
Deno.test('push worker requires POST', async () => {
  equal((await handleSendPush(new Request('https://example.com/send-push'))).status, 405);
});
Deno.test('missing Firebase configuration returns unavailable instead of simulating delivery', () =>
  withTestEnvironment(async () => {
    const response = await handleSendPush(
      new Request('https://example.com/send-push', {
        method: 'POST',
        headers: { authorization: 'Bearer test-worker-secret' },
      }),
    );
    equal(response.status, 503);
    equal((await response.json()).error, 'FIREBASE_NOT_CONFIGURED');
  }),
);

Deno.test(
  'authenticated room member flush delivers ownership transfer via Resend email when recipient has no devices',
  async () => {
    const fetchCalls: Array<{ url: string; init?: RequestInit }> = [];
    const queueUpdates: Array<Record<string, unknown>> = [];
    const notifId = '11111111-1111-4111-8111-111111111111';
    const roomId = '22222222-2222-4222-8222-222222222222';
    const senderId = '33333333-3333-4333-8333-333333333333';
    const recipientId = '44444444-4444-4444-8444-444444444444';

    const queueRow = {
      id: notifId,
      user_id: recipientId,
      notification_type: 'room_state_change',
      title: 'Squad ownership request',
      body: 'Dipak asked you to take over Our pair.',
      data: { room_id: roomId, action: 'take_over', from_user_id: senderId },
      status: 'pending',
    };

    const fakeSupabase = {
      auth: {
        getUser: async (token: string) =>
          token === 'sender-jwt'
            ? { data: { user: { id: senderId } }, error: null }
            : { data: { user: null }, error: { message: 'bad token' } },
      },
      rpc: async (fn: string, args?: Record<string, unknown>) => {
        if (fn === 'get_notification_email_target' && args?.p_user_id === recipientId) {
          return {
            data: {
              user_id: recipientId,
              email: 'naveen@example.com',
              nickname: 'Naveen',
              pause_all: false,
              room_requests_enabled: true,
              nudge_enabled: true,
            },
            error: null,
          };
        }
        return { data: null, error: null };
      },
      from: (table: string) => {
        if (table === 'push_notification_queue') {
          return {
            select: () => {
              const chain: Record<string, unknown> = {
                eq: () => chain,
                order: () => chain,
                limit: async () => ({ data: [queueRow], error: null }),
                maybeSingle: async () => ({ data: queueRow, error: null }),
              };
              return chain;
            },
            update: (payload: Record<string, unknown>) => {
              queueUpdates.push(payload);
              return { eq: async () => ({ error: null }) };
            },
          };
        }
        if (table === 'room_members') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  in: () => ({
                    maybeSingle: async () => ({ data: { user_id: senderId }, error: null }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'devices') {
          return {
            select: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    const response = await handleSendPush(
      new Request('https://example.com/send-push', {
        method: 'POST',
        headers: { authorization: 'Bearer sender-jwt', 'content-type': 'application/json' },
        body: JSON.stringify({ notification_id: notifId }),
      }),
      {
        createSupabase: (() => fakeSupabase) as unknown as SendPushDeps['createSupabase'],
        getEnv: (key: string) => {
          if (key === 'SUPABASE_URL') return 'https://example.supabase.co';
          if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'svc-key';
          if (key === 'PUSH_WORKER_SECRET') return 'worker-sec';
          if (key === 'RESEND_API_KEY') return 're_test';
          if (key === 'RESEND_FROM_EMAIL') return 'shibajyoti.maity06@gmail.com';
          if (key === 'FIREBASE_SERVICE_ACCOUNT') {
            return JSON.stringify({
              project_id: 'calipartner',
              client_email: 'firebase@calipartner.iam.gserviceaccount.com',
              private_key: 'unused-when-email-only',
            });
          }
          return undefined;
        },
        fetcher: (async (url: string | URL | Request, init?: RequestInit) => {
          fetchCalls.push({ url: String(url), init });
          return new Response(JSON.stringify({ id: 'email_1' }), { status: 200 });
        }) as typeof fetch,
      },
    );

    equal(response.status, 200);
    const payload = await response.json();
    equal(payload.email_sent, 1);
    equal(fetchCalls.length, 1);
    equal(fetchCalls[0]?.url, 'https://api.resend.com/emails');
    const sentEmail = JSON.parse(String(fetchCalls[0]?.init?.body));
    equal(sentEmail.to[0], 'naveen@example.com');
    equal(sentEmail.subject, 'Squad ownership request');
    equal(queueUpdates.length, 1);
    equal(queueUpdates[0]?.status, 'sent');

    const preview = buildNotificationEmail(
      'Squad ownership request',
      'Dipak asked you to take over Our pair.',
      'Naveen',
      { room_id: roomId, action: 'take_over' },
    );
    equal(preview.text.includes('Review ownership request'), true);
  },
);

Deno.test('authenticated flush rejects non-member users with 403', async () => {
  const notifId = '11111111-1111-4111-8111-111111111111';
  const roomId = '22222222-2222-4222-8222-222222222222';
  const fakeSupabase = {
    auth: {
      getUser: async () => ({ data: { user: { id: 'outsider-user' } }, error: null }),
    },
    from: (table: string) => {
      if (table === 'push_notification_queue') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: notifId,
                  user_id: 'recipient-user',
                  notification_type: 'room_state_change',
                  data: { room_id: roomId, from_user_id: 'sender-user' },
                  status: 'pending',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'room_members') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                in: () => ({
                  maybeSingle: async () => ({ data: null, error: null }),
                }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const response = await handleSendPush(
    new Request('https://example.com/send-push', {
      method: 'POST',
      headers: { authorization: 'Bearer outsider-jwt', 'content-type': 'application/json' },
      body: JSON.stringify({ notification_id: notifId }),
    }),
    {
      createSupabase: (() => fakeSupabase) as unknown as SendPushDeps['createSupabase'],
      getEnv: (key: string) => {
        if (key === 'SUPABASE_URL') return 'https://example.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'svc-key';
        if (key === 'PUSH_WORKER_SECRET') return 'worker-sec';
        return undefined;
      },
    },
  );

  equal(response.status, 403);
  equal((await response.json()).error, 'FORBIDDEN');
});
