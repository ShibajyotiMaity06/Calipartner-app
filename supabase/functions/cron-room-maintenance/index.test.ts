import { assertEquals, assertStringIncludes } from 'jsr:@std/assert';
import { buildTrialDay5Email, handleCronRoomMaintenance } from './index.ts';

Deno.test('buildTrialDay5Email formats 2-day warning without shaming', () => {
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
  assertEquals(email.subject, "Morning Crew's 7-day trial ends in 2 days");
  assertStringIncludes(email.text, 'Hi Priya');
  assertStringIncludes(email.text, 'ends in 2 days');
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
                  ends_at: '2026-11-28T00:00:00.000Z',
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

    const res = await handleCronRoomMaintenance(
      new Request('https://edge.local', { method: 'POST' }),
      {
        createSupabase: mockSupabase,
        getEnv: (key) => {
          if (key === 'SUPABASE_URL') return 'https://example.supabase.co';
          if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'service-role-key';
          if (key === 'RESEND_API_KEY') return 're_test_123';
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
      rpcCalls.some(
        (c) => c.fn === 'mark_trial_day5_email_sent' && c.args?.p_claim_id === 'claim-123',
      ),
      true,
    );
  },
);
