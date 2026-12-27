import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3';
import {
  MAX_APP_COMMAND_CHARS,
  buildAppCommandSystemPrompt,
  detectBackToTodayCommand,
  detectLogCodeword,
  formatAppCommandLabel,
  isValidIsoDate,
  parseAndValidateAppCommandOutput,
} from '../../../packages/core/src/appCommand.ts';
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

const DEFAULT_TOKENS = 180;
const DEFAULT_FREE_COST_USD = 0.0001;

async function callGroqJson(
  apiKey: string,
  model: string,
  systemPrompt: string,
  commandText: string,
): Promise<{ rawText: string; tokens: number; cost: number } | null> {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: JSON.stringify({ command: commandText }) },
        ],
        response_format: { type: 'json_object' },
        temperature: 0,
        max_tokens: 300,
      }),
    });
    if (!res.ok) {
      console.warn('GROQ_APP_COMMAND_HTTP', res.status);
      return null;
    }
    const json = await res.json();
    const rawText = json?.choices?.[0]?.message?.content || '';
    if (!rawText) return null;
    const tokens = json?.usage?.total_tokens || DEFAULT_TOKENS;
    return { rawText, tokens, cost: 0 };
  } catch {
    console.warn('GROQ_APP_COMMAND_UNAVAILABLE');
    return null;
  }
}

async function callGeminiJson(
  apiKey: string,
  systemPrompt: string,
  commandText: string,
): Promise<{ rawText: string; tokens: number; cost: number } | null> {
  try {
    const res = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      signal: AbortSignal.timeout(18000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify({ command: commandText }) }] }],
        generationConfig: {
          maxOutputTokens: 300,
          temperature: 0,
          thinkingConfig: { thinkingLevel: 'minimal' },
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      console.warn('GEMINI_APP_COMMAND_HTTP', res.status);
      return null;
    }
    const json = await res.json();
    const rawText = geminiText(json);
    if (!rawText) return null;
    const tokens = json?.usageMetadata?.totalTokenCount || DEFAULT_TOKENS;
    return { rawText, tokens, cost: DEFAULT_FREE_COST_USD };
  } catch {
    console.warn('GEMINI_APP_COMMAND_UNAVAILABLE');
    return null;
  }
}

async function callClaudeJson(
  apiKey: string,
  systemPrompt: string,
  commandText: string,
): Promise<{ rawText: string; tokens: number; cost: number } | null> {
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(18000),
      headers: claudeHeaders(apiKey, Deno.env.get('ANTHROPIC_WORKSPACE_ID')),
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 300,
        system: cachedClaudeText(systemPrompt),
        messages: [{ role: 'user', content: JSON.stringify({ command: commandText }) }],
      }),
    });
    if (!res.ok) {
      console.warn('CLAUDE_APP_COMMAND_HTTP', res.status);
      return null;
    }
    const json = await res.json();
    const rawText = claudeText(json);
    if (!rawText) return null;
    const usage = claudeUsage(json.usage, 'quick_note');
    return { rawText, tokens: usage.tokens, cost: usage.cost };
  } catch {
    console.warn('CLAUDE_APP_COMMAND_UNAVAILABLE');
    return null;
  }
}

/**
 * Free models first: Groq primary -> Groq backup -> Gemini Flash Lite -> Claude Haiku 5.5 fallback.
 */
async function runAppCommandModel(
  systemPrompt: string,
  commandText: string,
): Promise<{ rawText: string; tokens: number; cost: number } | null> {
  const groqModel = Deno.env.get('GROQ_MODEL') || 'qwen/qwen3.8-27b';
  for (const key of [Deno.env.get('GROQ_API_KEY'), Deno.env.get('GROQ_API_KEY_FALLBACK')]) {
    if (!key?.trim()) continue;
    const res = await callGroqJson(key.trim(), groqModel, systemPrompt, commandText);
    if (res) return res;
  }

  const geminiKey = Deno.env.get('GEMINI_API_KEY') || Deno.env.get('AI_API_KEY');
  if (geminiKey?.trim()) {
    const res = await callGeminiJson(geminiKey.trim(), systemPrompt, commandText);
    if (res) return res;
  }

  const claudeKey = Deno.env.get('ANTHROPIC_API_KEY') || Deno.env.get('CLAUDE_API_KEY');
  if (claudeKey?.trim()) {
    const res = await callClaudeJson(claudeKey.trim(), systemPrompt, commandText);
    if (res) return res;
  }

  return null;
}

export async function handleAppCommand(
  req: Request,
  dependencies: {
    admin?: SupabaseClient;
    complete?: (
      systemPrompt: string,
      commandText: string,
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
      today_date?: unknown;
      timezone?: unknown;
      request_id?: unknown;
    } | null;

    const commandText = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!commandText || commandText.length > MAX_APP_COMMAND_CHARS) {
      return Response.json(
        { code: 'INVALID_INPUT', error: 'Say or type a short command first.' },
        { status: 400, headers: corsHeaders },
      );
    }

    const logMatch = detectLogCodeword(commandText);
    if (logMatch.isLog) {
      const command = { action: 'log_note' as const, note_text: logMatch.strippedText };
      return Response.json(
        { command, label: formatAppCommandLabel(command) },
        { status: 200, headers: corsHeaders },
      );
    }

    const todayDate = isValidIsoDate(body?.today_date)
      ? body.today_date
      : new Date().toISOString().slice(0, 10);
    const backToday = detectBackToTodayCommand(commandText, todayDate);
    if (backToday) {
      return Response.json(backToday, { status: 200, headers: corsHeaders });
    }
    const timezone =
      typeof body?.timezone === 'string' && body.timezone.trim().length <= 64
        ? body.timezone.trim()
        : 'UTC';

    allowance = new AiAllowance(
      adminClient,
      userData.user.id,
      'quick_note',
      body?.request_id,
      corsHeaders,
    );
    const blocked = await allowance.begin({
      feature: 'app_command',
      text: commandText,
      today_date: todayDate,
      timezone,
    });
    if (blocked) return blocked;

    const systemPrompt = buildAppCommandSystemPrompt({ todayDate, timezone });
    const modelRes = dependencies.complete
      ? await dependencies.complete(systemPrompt, commandText)
      : await runAppCommandModel(systemPrompt, commandText);

    if (!modelRes) {
      await allowance.release();
      return Response.json(
        { code: 'AI_UNAVAILABLE', error: 'Could not handle that command right now.' },
        { status: 503, headers: corsHeaders },
      );
    }

    allowance.account(modelRes.tokens, modelRes.cost);
    const parsed = parseAndValidateAppCommandOutput(modelRes.rawText, commandText);
    return await allowance.finish(parsed, modelRes.tokens, modelRes.cost, 200);
  } catch {
    if (allowance) await allowance.release().catch(() => {});
    console.warn('APP_COMMAND_ERROR');
    return Response.json(
      { code: 'SERVER_ERROR', error: 'Could not run that command.' },
      { status: 500, headers: corsHeaders },
    );
  }
}

if (import.meta.main && typeof Deno !== 'undefined' && typeof Deno.serve === 'function') {
  Deno.serve((req) => handleAppCommand(req));
}
