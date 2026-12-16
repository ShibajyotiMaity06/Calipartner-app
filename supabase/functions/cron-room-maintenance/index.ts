import { createClient } from 'jsr:@supabase/supabase-js@2';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export interface Day5EmailTarget {
  claim_id: string;
  user_id: string;
  email: string;
  nickname: string;
  ends_at: string;
  room_id: string | null;
  room_name: string | null;
  member_count: number;
}

export function buildTrialDay5Email(target: Day5EmailTarget): {
  subject: string;
  html: string;
  text: string;
} {
  const squad = target.room_name || 'your squad';
  const endsDate = new Date(target.ends_at).toLocaleString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const membersLine =
    target.member_count > 1
      ? `All ${target.member_count} members keep their logs and chat history either way.`
      : 'All your logs and squad setup stay saved either way.';

  const subject = target.room_name
    ? `${target.room_name.replace(/[\r\n]+/g, ' ')}'s 7-day trial ends on ${endsDate}`
    : `Your 7-day squad trial ends on ${endsDate}`;

  const text = [
    `Hi ${target.nickname},`,
    '',
    `The 7-day free trial for ${squad} ends on ${endsDate}.`,
    '',
    `Upgrade to CaliPartner Pro by ${endsDate} to keep enjoying full CaliPartner and stop your rooms from getting frozen. Once frozen, leaderboard, chat, and Compare stay locked for every member until someone upgrades or you transfer ownership. ${membersLine}`,
    '',
    'Open CaliPartner -> Squad to upgrade to Pro or transfer ownership to another member.',
    '',
    '— CaliPartner',
  ].join('\n');

  const escapeHtml = (value: string) =>
    value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#0E0B08; color:#F7F0E7; padding:24px; border-radius:16px; max-width:520px; margin:0 auto;">
      <p style="color:#F4B67D; font-size:12px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; margin:0 0 8px;">7-DAY SQUAD TRIAL</p>
      <h1 style="font-size:22px; margin:0 0 12px; color:#F7F0E7;">${escapeHtml(subject)}</h1>
      <p style="color:#C9BCAC; line-height:1.5; margin:0 0 16px;">Hi ${escapeHtml(target.nickname)},</p>
      <p style="color:#C9BCAC; line-height:1.5; margin:0 0 16px;">
        <strong>${escapeHtml(squad)}</strong> finishes its 7-day free trial on <strong>${escapeHtml(endsDate)}</strong>.
      </p>
      <p style="color:#C9BCAC; line-height:1.5; margin:0 0 16px;">
        Upgrade to CaliPartner Pro before <strong>${escapeHtml(endsDate)}</strong> to keep enjoying full CaliPartner and stop your rooms from getting frozen. Once frozen, leaderboard, chat, and Compare stay locked until someone upgrades or you transfer ownership. ${escapeHtml(membersLine)}
      </p>
      <a href="https://app.calipartner.site/room" style="display:inline-block; background:#F4B67D; color:#1C1109; text-decoration:none; font-weight:700; padding:12px 20px; border-radius:999px;">Keep your squad going with Pro</a>
      <p style="color:#9A8E7F; font-size:12px; margin:20px 0 0;">Everyone can keep logging food and workouts for free even while a squad is paused.</p>
    </div>
  `.trim();

  return { subject, html, text };
}

export interface CronMaintenanceDeps {
  createSupabase?: typeof createClient;
  fetcher?: typeof fetch;
  getEnv?: (key: string) => string | undefined;
}

export async function handleCronRoomMaintenance(
  req: Request,
  deps: CronMaintenanceDeps = {},
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const getEnv =
    deps.getEnv ?? ((key: string) => (typeof Deno !== 'undefined' ? Deno.env.get(key) : undefined));
  const fetcher = deps.fetcher ?? fetch;
  const makeClient = deps.createSupabase ?? createClient;

  try {
    const cronSecret = getEnv('CRON_SECRET')?.trim() || '';
    const supabaseUrl = getEnv('SUPABASE_URL') || '';
    const supabaseServiceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY') || '';

    const providedCronSecret = req.headers.get('x-cron-secret')?.trim() || '';
    const authHeader = req.headers.get('authorization')?.trim() || '';
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';

    const authorizedByCronSecret = cronSecret.length > 0 && providedCronSecret === cronSecret;
    const authorizedByServiceRole =
      supabaseServiceKey.length > 0 && bearerToken === supabaseServiceKey;

    if (!authorizedByCronSecret && !authorizedByServiceRole) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({ error: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const supabase = makeClient(supabaseUrl, supabaseServiceKey);

    // 1. Call database function: process_room_lifecycle_cron()
    const { data, error } = await supabase.rpc('process_room_lifecycle_cron');

    if (error) {
      console.error('Error running process_room_lifecycle_cron:', error);
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Eligible from the start of Day 5. Include the actual deadline even on a late retry.
    const resendApiKey = getEnv('RESEND_API_KEY')?.trim() || '';
    const rawFrom = getEnv('RESEND_FROM_EMAIL')?.trim() || '';
    const rawReplyTo = getEnv('RESEND_REPLY_TO')?.trim() || '';
    const isPersonalWebmail = /@(gmail|googlemail|yahoo|outlook|hotmail)\./i.test(rawFrom);
    const fromEmail =
      rawFrom && !isPersonalWebmail ? rawFrom : 'CaliPartner <hello@calipartner.site>';
    const replyToEmail = rawReplyTo || (isPersonalWebmail ? rawFrom : '');
    let day5EmailsSent = 0;
    const day5EmailErrors: string[] = [];

    const { data: targetsRaw, error: targetsError } = await supabase.rpc(
      'get_trial_day5_email_targets',
    );
    if (targetsError) {
      console.warn('get_trial_day5_email_targets warning:', targetsError.message);
      day5EmailErrors.push('TARGET_LOOKUP_FAILED');
    } else if (Array.isArray(targetsRaw) && targetsRaw.length > 0) {
      if (!resendApiKey) {
        day5EmailErrors.push('EMAIL_PROVIDER_UNAVAILABLE');
      } else {
        for (const target of targetsRaw as Day5EmailTarget[]) {
          if (!target?.claim_id || !target?.email || !(Date.parse(target.ends_at) > Date.now()))
            continue;
          try {
            const emailContent = buildTrialDay5Email(target);
            const emailRes = await fetcher('https://api.resend.com/emails', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${resendApiKey}`,
                'Content-Type': 'application/json',
                'Idempotency-Key': `trial-day5-${target.claim_id}`,
              },
              body: JSON.stringify({
                from: fromEmail,
                ...(replyToEmail ? { reply_to: replyToEmail } : {}),
                to: [target.email],
                subject: emailContent.subject,
                html: emailContent.html,
                text: emailContent.text,
              }),
            });

            const receipt = await emailRes.json().catch(() => null);
            if (!emailRes.ok || typeof receipt?.id !== 'string' || !receipt.id.trim()) {
              day5EmailErrors.push('EMAIL_NOT_CONFIRMED');
              continue;
            }

            const { data: marked, error: markError } = await supabase.rpc(
              'mark_trial_day5_email_sent',
              {
                p_claim_id: target.claim_id,
              },
            );
            if (markError || typeof marked !== 'boolean') {
              day5EmailErrors.push('REMINDER_RECORD_FAILED');
            } else if (marked) {
              day5EmailsSent += 1;
            }
          } catch {
            day5EmailErrors.push('REMINDER_REQUEST_FAILED');
          }
        }
      }
    }

    return new Response(
      JSON.stringify({
        success: day5EmailErrors.length === 0,
        maintenanceCompleted: true,
        result: data,
        day5EmailsSent,
        day5EmailErrors,
        timestamp: new Date().toISOString(),
      }),
      {
        status: day5EmailErrors.length ? 502 : 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

declare const Deno: {
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
  env: { get: (key: string) => string | undefined };
};

if (import.meta.main) {
  Deno.serve((req) => handleCronRoomMaintenance(req));
}
