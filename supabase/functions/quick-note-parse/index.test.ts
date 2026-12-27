import { assertEquals } from 'jsr:@std/assert@1';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3';
import { handleQuickNoteParse } from './index.ts';

function fakeAdmin(): SupabaseClient {
  return {
    auth: {
      getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }),
    },
    rpc: async (name: string) => {
      if (name === 'begin_ai_request') return { data: { lease_id: 'lease-1' }, error: null };
      if (name === 'finish_ai_request') return { data: { saved: true }, error: null };
      return { data: null, error: null };
    },
  } as unknown as SupabaseClient;
}

Deno.test('rejects empty note text', async () => {
  const res = await handleQuickNoteParse(
    new Request('http://localhost', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    }),
    { admin: fakeAdmin() },
  );
  assertEquals(res.status, 400);
});

Deno.test('parses valid quick note and returns validated items', async () => {
  const res = await handleQuickNoteParse(
    new Request('http://localhost', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'dumbbell press 3 reps 30kg and drank 500ml water',
        meal_section: 'lunch',
        local_date: '2026-12-27',
        units: 'metric',
        request_id: '00000000-0000-4000-8000-000000000001',
      }),
    }),
    {
      admin: fakeAdmin(),
      complete: async () => ({
        rawText: JSON.stringify({
          items: [
            {
              kind: 'workout',
              exercise_name: 'Dumbbell press',
              sets: [{ reps: 3, weight_kg: 30 }],
              duration_minutes: 5,
            },
            { kind: 'water', amount_ml: 500 },
          ],
        }),
        tokens: 180,
        cost: 0,
      }),
    },
  );
  assertEquals(res.status, 200);
  const json = await res.json();
  assertEquals(json.items.length, 2);
  assertEquals(json.items[0].kind, 'workout');
  assertEquals(json.items[1].kind, 'water');
});
