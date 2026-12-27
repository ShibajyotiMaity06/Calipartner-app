import { assertEquals } from 'jsr:@std/assert@1';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3';
import { handleVoiceTranscribe } from './index.ts';

function fakeAdmin(opts: { allowed?: boolean; code?: string; consent?: boolean }): SupabaseClient {
  return {
    auth: {
      getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }),
    },
    rpc: async () => ({
      data: { allowed: opts.allowed ?? true, code: opts.code ?? null },
      error: null,
    }),
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            limit: async () => ({
              data: opts.consent === false ? [] : [{ id: 'c1' }],
              error: null,
            }),
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;
}

const sampleBase64 = btoa('a'.repeat(512));

Deno.test('rejects unauthenticated requests', async () => {
  const res = await handleVoiceTranscribe(new Request('http://localhost', { method: 'POST' }), {
    admin: fakeAdmin({}),
  });
  assertEquals(res.status, 401);
});

Deno.test('blocks non-pro users', async () => {
  const res = await handleVoiceTranscribe(
    new Request('http://localhost', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio_base64: sampleBase64, mime_type: 'audio/m4a' }),
    }),
    { admin: fakeAdmin({ allowed: false, code: 'UPGRADE_REQUIRED' }) },
  );
  assertEquals(res.status, 403);
});

Deno.test('transcribes valid audio for authorized pro user with consent', async () => {
  const res = await handleVoiceTranscribe(
    new Request('http://localhost', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio_base64: sampleBase64, mime_type: 'audio/m4a' }),
    }),
    {
      admin: fakeAdmin({ allowed: true, consent: true }),
      transcribe: async () => 'dumbbell press 3 sets 10 reps 30kg',
    },
  );
  assertEquals(res.status, 200);
  const json = await res.json();
  assertEquals(json.text, 'dumbbell press 3 sets 10 reps 30kg');
});
