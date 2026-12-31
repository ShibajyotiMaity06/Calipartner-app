import { createClient } from 'jsr:@supabase/supabase-js@2';
import { signR2Url } from '../_shared/r2.ts';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PAID_COMPANIONS = new Set(['marlo', 'bean']);
const COMPANION_STATES = ['idle', 'water', 'steps', 'run'] as const;
const ASSET_VERSION = 1;

export async function handleCompanionAssets(
  req: Request,
  deps: {
    makeClient?: typeof createClient;
    signer?: typeof signR2Url;
  } = {},
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'UNAUTHENTICATED' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const admin = (deps.makeClient ?? createClient)(supabaseUrl, supabaseServiceKey);
    const token = authHeader.replace(/^Bearer\s+/i, '');

    const {
      data: { user },
      error: userError,
    } = await admin.auth.getUser(token);
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'UNAUTHENTICATED' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as { companionId?: string; preview?: boolean };
    const companionId = String(body?.companionId || '').toLowerCase();
    if (!PAID_COMPANIONS.has(companionId)) {
      return new Response(JSON.stringify({ error: 'INVALID_COMPANION' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: unlock } = await admin
      .from('user_companion_unlocks')
      .select('id')
      .eq('user_id', user.id)
      .eq('companion_id', companionId)
      .is('revoked_at', null)
      .maybeSingle();

    const isOwned = Boolean(unlock);
    if (!isOwned) {
      if (!body.preview) {
        return new Response(JSON.stringify({ error: 'COMPANION_LOCKED' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      // Enforce one-time preview atomically so non-owners cannot repeatedly pull paid clips.
      const { data: previewRow, error: previewErr } = await admin
        .from('companion_previews')
        .upsert(
          { user_id: user.id, companion_id: companionId, previewed_at: new Date().toISOString() },
          { onConflict: 'user_id,companion_id', ignoreDuplicates: true },
        )
        .select('user_id')
        .maybeSingle();
      if (previewErr || !previewRow) {
        return new Response(JSON.stringify({ error: 'COMPANION_LOCKED' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const expiresInSeconds = isOwned ? 600 : 120;
    const statesToSign = isOwned ? COMPANION_STATES : (['idle'] as const);
    const sign = deps.signer ?? signR2Url;
    const files: Record<string, string> = {};
    for (const state of statesToSign) {
      const key = `companions/v${ASSET_VERSION}/${companionId}_${state}.mp4`;
      files[state] = await sign({ method: 'GET', key, expiresInSeconds });
    }

    return new Response(
      JSON.stringify({
        version: ASSET_VERSION,
        companionId,
        owned: isOwned,
        expiresInSeconds,
        files,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  } catch {
    return new Response(JSON.stringify({ error: 'COMPANION_ASSETS_UNAVAILABLE' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

if (import.meta.main) {
  Deno.serve((req) => handleCompanionAssets(req));
}
