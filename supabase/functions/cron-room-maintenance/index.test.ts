import { assertEquals, assertStringIncludes } from 'jsr:@std/assert';
import { buildTrialDay5Email, handleCronRoomMaintenance } from './index.ts';

Deno.test('Trial reminder includes the actual deadline even on a late retry', () => {
  const email = buildTrialDay5Email({
    claim_id: 'claim-1',
    user_id: 'user-1',
    email: 'host@example.com',
    nickname: 'Priya',
    ends_at: '2026-11-28T00:00:00.000Z',
    room_id: 'room-1',
    room_name: 'Morning Crew',
    member_count: 5,
  });
  assertStringIncludes(email.subject, "Morning Crew's 7-day trial ends on");
  assertStringIncludes(email.subject, 'UTC');
  assertStringIncludes(email.text, 'Hi Priya');
  assertStringIncludes(email.text, 'Nov 28, 2026');
  assertStringIncludes(email.text, 'enjoying full CaliPartner');
  assertStringIncludes(email.text, 'rooms from getting frozen');
  assertStringIncludes(email.text, 'transfer ownership');
  assertStringIncludes(email.html, 'Keep your squad going with Pro');
});

Deno.test(
  'handleCronRoomMaintenance sends Day-5 Resend email and marks claim idempotently',
  async () => {
    const rpcCalls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
    const fetchCalls: Array<{ url: string; init?: RequestInit }> = [];

    const mockSupabase = () =>
      ({
        rpc: async (fn: string, args?: Record<string, unknown>) => {
          rpcCalls.push({ fn, args });
          if (fn === 'process_room_lifecycle_cron') return { data: { deleted: 0 }, error: null };
          if (fn === 'get_trial_day5_email_targets') {
            return {
              data: [
                {
                  claim_id: 'claim-123',
                  user_id: 'user-1',
                  email: 'host@example.com',
                  nickname: 'Priya',
                  ends_at: new Date(Date.now() + 36 * 3600000).toISOString(),
                  room_id: 'room-1',
                  room_name: 'Morning Crew',
                  member_count: 5,
                },
              ],
              error: null,
            };
          }
          if (fn === 'mark_trial_day5_email_sent') return { data: true, error: null };
          return { data: null, error: null };
        },
      }) as never;

    // Reject unauthorized requests
    const unauthorizedRes = await handleCronRoomMaintenance(
      new Request('https://edge.local', { method: 'POST' }),
      {
        createSupabase: mockSupabase,
        getEnv: (key) => {
          if (key === 'SUPABASE_URL') return 'https://example.supabase.co';
          if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'service-role-key';
          if (key === 'CRON_SECRET') return 'cron-secret-123';
          return undefined;
        },
      },
    );
    assertEquals(unauthorizedRes.status, 401);

    const res = await handleCronRoomMaintenance(
      new Request('https://edge.local', {
        method: 'POST',
        headers: { 'x-cron-secret': 'cron-secret-123' },
      }),
      {
        createSupabase: mockSupabase,
        getEnv: (key) => {
          if (key === 'SUPABASE_URL') return 'https://example.supabase.co';
          if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'service-role-key';
          if (key === 'CRON_SECRET') return 'cron-secret-123';
          if (key === 'RESEND_API_KEY') return 're_test_123';
          if (key === 'RESEND_FROM_EMAIL') return 'shibajyoti.maity06@gmail.com';
          return undefined;
        },
        fetcher: async (url, init) => {
          fetchCalls.push({ url: String(url), init });
          return new Response(JSON.stringify({ id: 'email_1' }), { status: 200 });
        },
      },
    );

    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.day5EmailsSent, 1);
    assertEquals(body.day5EmailErrors, []);
    assertEquals(fetchCalls.length, 1);
    assertEquals(fetchCalls[0]?.url, 'https://api.resend.com/emails');
    assertEquals(
      new Headers(fetchCalls[0]?.init?.headers).get('Idempotency-Key'),
      'trial-day5-claim-123',
    );
    const sentPayload = JSON.parse(String(fetchCalls[0]?.init?.body));
    assertEquals(sentPayload.from, 'CaliPartner <hello@calipartner.site>');
    assertEquals(sentPayload.reply_to, 'shibajyoti.maity06@gmail.com');
    assertEquals(
      rpcCalls.some(
        (c) => c.fn === 'mark_trial_day5_email_sent' && c.args?.p_claim_id === 'claim-123',
      ),
      true,
    );
  },
);

Deno.test(
  'No false delivery on missing credentials, provider failure, duplicate or expired targets',
  async () => {
    for (const mode of [
      'missing',
      'failed',
      'unconfirmed',
      'duplicate',
      'expired',
      'record',
    ] as const) {
      let sent = 0;
      let marks = 0;
      const res = await handleCronRoomMaintenance(
        new Request('https://test.example/maintenance', {
          method: 'POST',
          headers: { 'x-cron-secret': 'test' },
        }),
        {
          getEnv: (name) => (name === 'RESEND_API_KEY' && mode === 'missing' ? '' : 'test'),
          createSupabase: () =>
            ({
              rpc: async (fn: string) => {
                if (fn === 'get_trial_day5_email_targets')
                  return {
                    data: [
                      {
                        claim_id: 'synthetic',
                        email: 'host@example.invalid',
                        nickname: 'Member',
                        ends_at: new Date(
                          Date.now() + (mode === 'expired' ? -1 : 3600000),
                        ).toISOString(),
                      },
                    ],
                    error: null,
                  };
                if (fn === 'mark_trial_day5_email_sent') {
                  marks++;
                  return {
                    data: mode !== 'duplicate',
                    error: mode === 'record' ? { message: 'unavailable' } : null,
                  };
                }
                return { data: {}, error: null };
              },
            }) as never,
          fetcher: async () => {
            sent++;
            return Response.json(mode === 'unconfirmed' ? {} : { id: 'receipt' }, {
              status: mode === 'failed' ? 503 : 200,
            });
          },
        },
      );
      const result = await res.json();
      assertEquals(result.maintenanceCompleted, true);
      assertEquals(result.day5EmailsSent, 0);
      assertEquals(res.status, mode === 'duplicate' || mode === 'expired' ? 200 : 502);
      assertEquals(sent, mode === 'missing' || mode === 'expired' ? 0 : 1);
      assertEquals(marks, mode === 'duplicate' || mode === 'record' ? 1 : 0);
    }
  },
);
