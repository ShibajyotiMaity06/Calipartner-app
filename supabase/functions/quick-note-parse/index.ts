import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3';
import {
  MAX_QUICK_NOTE_CHARS,
  buildQuickNoteSystemPrompt,
  parseAndValidateQuickNoteOutput,
} from '../../../packages/core/src/quickNote.ts';
import type { MealSection, Units } from '../../../packages/core/src/types.ts';
import { AiAllowance } from '../_shared/aiAllowance.ts';
import {
  CLAUDE_MODEL,
  GEMINI_ENDPOINT,
  cachedClaudeText,
  claudeHeaders,
  claudeText,
  claudeUsage,
  geminiText,
} from '../_shared/aiModels.ts';

declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
  env: { get: (key: string) => string | undefined };
};

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const VALID_SECTIONS: readonly MealSection[] = ['breakfast', 'lunch', 'dinner', 'snacks'];
const DEFAULT_TOKENS = 250;
const DEFAULT_FREE_COST_USD = 0.0002;

async function callGroqJson(
  apiKey: string,
  model: string,
  systemPrompt: string,
  noteText: string,
): Promise<{ rawText: string; tokens: number; cost: number } | null> {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(20000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: JSON.stringify({ note: noteText }) },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.1,
        max_tokens: 1200,
      }),
    });
    if (!res.ok) {
      console.warn('GROQ_QUICKNOTE_HTTP', res.status);
      return null;
    }
    const json = await res.json();
    const rawText = json?.choices?.[0]?.message?.content || '';
    if (!rawText) return null;
    const tokens = json?.usage?.total_tokens || DEFAULT_TOKENS;
    return { rawText, tokens, cost: 0 };
  } catch {
    console.warn('GROQ_QUICKNOTE_UNAVAILABLE');
    return null;
  }
}

async function callGeminiJson(
  apiKey: string,
  systemPrompt: string,
  noteText: string,
): Promise<{ rawText: string; tokens: number; cost: number } | null> {
  try {
    const res = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      signal: AbortSignal.timeout(25000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify({ note: noteText }) }] }],
        generationConfig: {
          maxOutputTokens: 1200,
          temperature: 0.1,
          thinkingConfig: { thinkingLevel: 'minimal' },
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      console.warn('GEMINI_QUICKNOTE_HTTP', res.status);
      return null;
    }
    const json = await res.json();
    const rawText = geminiText(json);
    if (!rawText) return null;
    const tokens = json?.usageMetadata?.totalTokenCount || DEFAULT_TOKENS;
    return { rawText, tokens, cost: DEFAULT_FREE_COST_USD };
  } catch {
    console.warn('GEMINI_QUICKNOTE_UNAVAILABLE');
    return null;
  }
}

async function callClaudeJson(
  apiKey: string,
  systemPrompt: string,
  noteText: string,
): Promise<{ rawText: string; tokens: number; cost: number } | null> {
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(25000),
      headers: claudeHeaders(apiKey, Deno.env.get('ANTHROPIC_WORKSPACE_ID')),
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 1200,
        system: cachedClaudeText(systemPrompt),
        messages: [{ role: 'user', content: JSON.stringify({ note: noteText }) }],
      }),
    });
    if (!res.ok) {
      console.warn('CLAUDE_QUICKNOTE_HTTP', res.status);
      return null;
    }
    const json = await res.json();
    const rawText = claudeText(json);
    if (!rawText) return null;
    const usage = claudeUsage(json.usage, 'quick_note');
    return { rawText, tokens: usage.tokens, cost: usage.cost };
  } catch {
    console.warn('CLAUDE_QUICKNOTE_UNAVAILABLE');
    return null;
  }
}

/**
 * Free models first: Groq primary -> Groq backup -> Gemini Flash Lite -> Claude Haiku 5.5 fallback.
 */
async function runQuickNoteModel(
  systemPrompt: string,
  noteText: string,
): Promise<{ rawText: string; tokens: number; cost: number } | null> {
  const groqModel = Deno.env.get('GROQ_MODEL') || 'qwen/qwen3.8-27b';
  for (const key of [Deno.env.get('GROQ_API_KEY'), Deno.env.get('GROQ_API_KEY_FALLBACK')]) {
    if (!key?.trim()) continue;
    const res = await callGroqJson(key.trim(), groqModel, systemPrompt, noteText);
    if (res) return res;
  }

  const geminiKey = Deno.env.get('GEMINI_API_KEY') || Deno.env.get('AI_API_KEY');
  if (geminiKey?.trim()) {
    const res = await callGeminiJson(geminiKey.trim(), systemPrompt, noteText);
    if (res) return res;
  }

  const claudeKey = Deno.env.get('ANTHROPIC_API_KEY') || Deno.env.get('CLAUDE_API_KEY');
  if (claudeKey?.trim()) {
    const res = await callClaudeJson(claudeKey.trim(), systemPrompt, noteText);
    if (res) return res;
  }

  return null;
}

export async function handleQuickNoteParse(
  req: Request,
  dependencies: {
    admin?: SupabaseClient;
    complete?: (
      systemPrompt: string,
      noteText: string,
    ) => Promise<{ rawText: string; tokens: number; cost: number } | null>;
  } = {},
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: corsHeaders });
  }

  let allowance: AiAllowance | null = null;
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

    const body = (await req.json().catch(() => null)) as {
      text?: unknown;
      meal_section?: unknown;
      local_date?: unknown;
      units?: unknown;
      request_id?: unknown;
    } | null;

    const noteText = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!noteText || noteText.length > MAX_QUICK_NOTE_CHARS) {
      return Response.json(
        { code: 'INVALID_INPUT', error: 'Write or speak a short note before logging.' },
        { status: 400, headers: corsHeaders },
      );
    }

    const rawSection = typeof body?.meal_section === 'string' ? body.meal_section : '';
    const defaultMealSection: MealSection = (VALID_SECTIONS as readonly string[]).includes(
      rawSection,
    )
      ? (rawSection as MealSection)
      : 'snacks';
    const localDate =
      typeof body?.local_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.local_date)
        ? body.local_date
        : new Date().toISOString().slice(0, 10);
    const units: Units = body?.units === 'imperial' ? 'imperial' : 'metric';

    allowance = new AiAllowance(
      adminClient,
      userData.user.id,
      'quick_note',
      body?.request_id,
      corsHeaders,
    );
    const blocked = await allowance.begin({
      feature: 'quick_note',
      text: noteText,
      meal_section: defaultMealSection,
      local_date: localDate,
      units,
    });
    if (blocked) return blocked;

    const systemPrompt = buildQuickNoteSystemPrompt({ defaultMealSection, localDate, units });
    const modelRes = dependencies.complete
      ? await dependencies.complete(systemPrompt, noteText)
      : await runQuickNoteModel(systemPrompt, noteText);

    if (!modelRes) {
      await allowance.release();
      return Response.json(
        { code: 'AI_UNAVAILABLE', error: 'Could not read your note right now. Try again.' },
        { status: 503, headers: corsHeaders },
      );
    }

    allowance.account(modelRes.tokens, modelRes.cost);
    const parsed = parseAndValidateQuickNoteOutput(modelRes.rawText, defaultMealSection);
    return await allowance.finish(
      { items: parsed.items, warnings: parsed.warnings },
      modelRes.tokens,
      modelRes.cost,
      200,
    );
  } catch {
    if (allowance) await allowance.release().catch(() => {});
    console.warn('QUICK_NOTE_PARSE_ERROR');
    return Response.json(
      { code: 'SERVER_ERROR', error: 'Could not parse your note.' },
      { status: 500, headers: corsHeaders },
    );
  }
}

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') {
  Deno.serve((req) => handleQuickNoteParse(req));
}
