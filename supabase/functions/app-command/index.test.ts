import { assertEquals } from 'jsr:@std/assert@1';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3';
import { handleAppCommand } from './index.ts';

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

Deno.test('rejects empty command text', async () => {
  const res = await handleAppCommand(
    new Request('http://localhost', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    }),
    { admin: fakeAdmin() },
  );
  assertEquals(res.status, 400);
});

Deno.test('short-circuits explicit log codeword without calling the model', async () => {
  let called = false;
  const res = await handleAppCommand(
    new Request('http://localhost', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'log 2 boiled eggs' }),
    }),
    {
      admin: fakeAdmin(),
      complete: async () => {
        called = true;
        return null;
      },
    },
  );
  assertEquals(res.status, 200);
  assertEquals(called, false);
  const json = await res.json();
  assertEquals(json.command.action, 'log_note');
  assertEquals(json.command.note_text, '2 boiled eggs');
});

Deno.test('routes navigation command cleanly via validated model JSON', async () => {
  const res = await handleAppCommand(
    new Request('http://localhost', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'I want to see my workouts on 12th December 2026',
        today_date: '2026-12-27',
        timezone: 'Asia/Kolkata',
        request_id: '00000000-0000-4000-8000-000000000002',
      }),
    }),
    {
      admin: fakeAdmin(),
      complete: async () => ({
        rawText: JSON.stringify({ action: 'open_workouts', date: '2026-12-12', view: 'history' }),
        tokens: 120,
        cost: 0,
      }),
    },
  );
  assertEquals(res.status, 200);
  const json = await res.json();
  assertEquals(json.command.action, 'open_workouts');
  assertEquals(json.command.date, '2026-12-12');
  assertEquals(json.command.view, 'history');
});

Deno.test(
  'routes "come back to today" deterministically to open_diary without model call',
  async () => {
    let called = false;
    const res = await handleAppCommand(
      new Request('http://localhost', {
        method: 'POST',
        headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'come back to today', today_date: '2026-12-27' }),
      }),
      {
        admin: fakeAdmin(),
        complete: async () => {
          called = true;
          return null;
        },
      },
    );
    assertEquals(res.status, 200);
    assertEquals(called, false);
    const json = await res.json();
    assertEquals(json.command.action, 'open_diary');
    assertEquals(json.command.date, '2026-12-27');
  },
);

Deno.test('routes "come back to today" deterministically to open_diary without model call', async () => {
  let called = false;
  const res = await handleAppCommand(
    new Request('http://localhost', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'come back to today', today_date: '2026-12-27' }),
    }),
    {
      admin: fakeAdmin(),
      complete: async () => {
        called = true;
        return null;
      },
    },
  );
  assertEquals(res.status, 200);
  assertEquals(called, false);
  const json = await res.json();
  assertEquals(json.command.action, 'open_diary');
  assertEquals(json.command.date, '2026-12-27');
});
