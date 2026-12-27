import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3';
import {
  MAX_VOICE_CLIP_BYTES,
  audioExtensionForMime,
  isAllowedAudioMimeType,
  normalizeAudioMimeType,
} from '../../../packages/core/src/quickNote.ts';
import { aiAccessResponse } from '../_shared/aiAllowance.ts';

declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
  env: { get: (key: string) => string | undefined };
};

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GROQ_TRANSCRIPTION_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const GROQ_WHISPER_MODEL = 'whisper-large-v3-turbo';

function decodeBase64(raw: string): Uint8Array | null {
  try {
    const clean = raw.replace(/^data:audio\/[a-z0-9.+-]+(?:;[^,]*)?;base64,/i, '').trim();
    if (!clean) return null;
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function callGroqWhisper(
  apiKey: string,
  bytes: Uint8Array,
  mimeType: string,
  filename: string,
): Promise<string | null> {
  try {
    const form = new FormData();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    form.append('file', new Blob([copy.buffer], { type: mimeType }), filename);
    form.append('model', GROQ_WHISPER_MODEL);
    form.append('response_format', 'json');
    form.append('temperature', '0');

    const res = await fetch(GROQ_TRANSCRIPTION_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(25000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
    });
    if (!res.ok) {
      console.warn('GROQ_WHISPER_HTTP', res.status);
      return null;
    }
    const json = (await res.json()) as { text?: unknown };
    return typeof json?.text === 'string' ? json.text.trim() : null;
  } catch {
    console.warn('GROQ_WHISPER_UNAVAILABLE');
    return null;
  }
}

export async function handleVoiceTranscribe(
  req: Request,
  dependencies: {
    admin?: SupabaseClient;
    transcribe?: (bytes: Uint8Array, mimeType: string, filename: string) => Promise<string | null>;
  } = {},
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization') || req.headers.get('authorization');
    if (!authHeader) {
      return Response.json(
        { code: 'UNAUTHENTICATED', error: 'Missing authorization header' },
        { status: 401, headers: corsHeaders },
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!dependencies.admin && (!supabaseUrl || !supabaseServiceKey)) {
      return Response.json(
        { code: 'CONFIG_ERROR', error: 'Server misconfiguration' },
        { status: 500, headers: corsHeaders },
      );
    }

    const adminClient = dependencies.admin ?? createClient(supabaseUrl, supabaseServiceKey);
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
    if (userErr || !userData?.user?.id) {
      return Response.json(
        { code: 'UNAUTHENTICATED', error: 'Invalid session' },
        { status: 401, headers: corsHeaders },
      );
    }
    const userId = userData.user.id;

    // Gate on active Pro entitlement, consent & dedicated 1000/month voice quota.
    const { data: accessRaw, error: accessErr } = await adminClient.rpc('ai_monthly_access', {
      p_user_id: userId,
      p_feature: 'voice_transcribe',
    });
    const access = accessRaw as { allowed?: boolean; code?: string } | null;
    if (accessErr || !access) {
      return aiAccessResponse('ALLOWANCE_UNAVAILABLE', 'voice_transcribe', corsHeaders);
    }
    if (!access.allowed) {
      return aiAccessResponse(access.code ?? 'UPGRADE_REQUIRED', 'voice_transcribe', corsHeaders);
    }

    // Require explicit AI processing consent before uploading voice audio to Groq.
    const { data: consentRows, error: consentErr } = await adminClient
      .from('consent_records')
      .select('id')
      .eq('user_id', userId)
      .eq('consent_type', 'ai_processing')
      .limit(1);
    if (consentErr) {
      return aiAccessResponse('ALLOWANCE_UNAVAILABLE', 'voice_transcribe', corsHeaders);
    }
    if (!Array.isArray(consentRows) || consentRows.length === 0) {
      return aiAccessResponse('CONSENT_REQUIRED', 'voice_transcribe', corsHeaders);
    }

    let bytes: Uint8Array | null = null;
    let rawMime = '';
    let requestedFilename = '';

    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      if (file instanceof File) {
        rawMime = file.type || 'audio/mp4';
        requestedFilename = file.name || '';
        bytes = new Uint8Array(await file.arrayBuffer());
      }
    } else {
      const body = (await req.json().catch(() => null)) as {
        audio_base64?: unknown;
        mime_type?: unknown;
        filename?: unknown;
      } | null;
      if (body && typeof body.audio_base64 === 'string') {
        rawMime = typeof body.mime_type === 'string' ? body.mime_type : 'audio/mp4';
        requestedFilename = typeof body.filename === 'string' ? body.filename : '';
        bytes = decodeBase64(body.audio_base64);
      }
    }

    if (!bytes || bytes.byteLength < 256) {
      return Response.json(
        { code: 'INVALID_AUDIO', error: 'Recording is empty or too short.' },
        { status: 400, headers: corsHeaders },
      );
    }
    if (bytes.byteLength > MAX_VOICE_CLIP_BYTES) {
      return Response.json(
        { code: 'AUDIO_TOO_LARGE', error: 'Recording is too long. Keep clips under 60 seconds.' },
        { status: 400, headers: corsHeaders },
      );
    }
    if (!isAllowedAudioMimeType(rawMime)) {
      return Response.json(
        { code: 'INVALID_AUDIO_TYPE', error: 'Unsupported audio format.' },
        { status: 400, headers: corsHeaders },
      );
    }

    const mimeType = normalizeAudioMimeType(rawMime);
    const ext = audioExtensionForMime(mimeType);
    const filename = requestedFilename
      ? requestedFilename.replace(/[^a-z0-9._-]/gi, '_').slice(0, 48)
      : `note.${ext}`;

    let transcript: string | null = null;
    if (dependencies.transcribe) {
      transcript = await dependencies.transcribe(bytes, mimeType, filename);
    } else {
      for (const key of [Deno.env.get('GROQ_API_KEY'), Deno.env.get('GROQ_API_KEY_FALLBACK')]) {
        if (!key?.trim()) continue;
        transcript = await callGroqWhisper(key.trim(), bytes, mimeType, filename);
        if (transcript !== null) break;
      }
    }

    if (transcript === null) {
      return Response.json(
        { code: 'TRANSCRIBE_UNAVAILABLE', error: 'Voice transcription is unavailable right now.' },
        { status: 503, headers: corsHeaders },
      );
    }

    // Count this transcription toward the 1000/month voice_transcribe quota (idempotent via lease).
    const requestId = crypto.randomUUID();
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`${userId}:${requestId}:${bytes.byteLength}`),
    );
    const inputHash = Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    const { data: begunRaw } = await adminClient.rpc('begin_ai_request', {
      p_user_id: userId,
      p_request_id: requestId,
      p_feature: 'voice_transcribe',
      p_input_hash: inputHash,
    });
    const begun = begunRaw as { lease_id?: string } | null;
    if (begun?.lease_id) {
      await adminClient.rpc('finish_ai_request', {
        p_user_id: userId,
        p_request_id: requestId,
        p_lease_id: begun.lease_id,
        p_response: { body: { counted: true }, status: 200 },
        p_tokens: 0,
        p_cost: 0.0002,
      });
    }

    return Response.json({ text: transcript }, { status: 200, headers: corsHeaders });
  } catch {
    console.warn('VOICE_TRANSCRIBE_ERROR');
    return Response.json(
      { code: 'SERVER_ERROR', error: 'Could not transcribe audio.' },
      { status: 500, headers: corsHeaders },
    );
  }
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') {
  Deno.serve((req) => handleVoiceTranscribe(req));
}
