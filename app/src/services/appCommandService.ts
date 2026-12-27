import { parseAndValidateAppCommandOutput, type ParsedAppCommand } from '@calipartner/core';
import type { SupabaseFunctionsClient } from './aiFoodPhotoService';
import { generateClientUuid } from './foodService';

export class AppCommandServiceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppCommandServiceError';
  }
}

async function extractInvokeError(error: {
  message?: string;
  context?: { json?: () => Promise<Record<string, unknown>> };
}): Promise<{ code: string; message: string }> {
  let code = 'SERVER_ERROR';
  let message = error.message || 'Request failed';
  try {
    const json = await error.context?.json?.();
    if (json && typeof json.code === 'string') code = json.code;
    if (json && typeof json.error === 'string') message = json.error;
  } catch {
    // Fallback to generic message
  }
  return { code, message };
}

export async function runAppCommand(
  supabase: SupabaseFunctionsClient,
  params: {
    text: string;
    todayDate: string;
    timezone: string;
    requestId?: string;
  },
): Promise<ParsedAppCommand> {
  if (!supabase.functions?.invoke) {
    throw new AppCommandServiceError('SERVER_ERROR', 'Commands unavailable.');
  }
  const { data, error } = await supabase.functions.invoke('app-command', {
    body: {
      text: params.text.trim(),
      today_date: params.todayDate,
      timezone: params.timezone,
      request_id: params.requestId ?? generateClientUuid(),
    },
  });
  if (error) {
    const parsed = await extractInvokeError(error);
    throw new AppCommandServiceError(parsed.code, parsed.message);
  }
  if (!data?.command || typeof data.command !== 'object') {
    throw new AppCommandServiceError('SERVER_ERROR', 'Could not understand that command.');
  }
  return parseAndValidateAppCommandOutput(JSON.stringify(data.command), params.text);
}
