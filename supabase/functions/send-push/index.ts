// Supabase Edge Function: send-push
// FCM HTTP v1 push notification dispatcher with Google OAuth2, batching, and stale token cleanup.
// Complies with PRD 6.12, 7.1 and AGENT_RULES.md.

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export async function canDeliverChatPush(
  admin: SupabaseClient,
  userId: string,
  roomId: string,
  messageId: string,
) {
  if (!userId || !roomId || !messageId) return false;
  const { data, error } = await admin.rpc('can_deliver_squad_chat_push', {
    p_user_id: userId,
    p_room_id: roomId,
    p_message_id: messageId,
  });
  return !error && data === true;
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

// In-memory token cache for Google OAuth access token
let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function pemToBinary(pem: string): Uint8Array {
  const b64 = pem
    .replace(/-----BEGIN[ A-Z0-9_-]+-----/g, '')
    .replace(/-----END[ A-Z0-9_-]+-----/g, '')
    .replace(/\s+/g, '');
  const binaryString = atob(b64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function base64UrlEncode(data: string | Uint8Array): string {
  let b64: string;
  if (typeof data === 'string') {
    b64 = btoa(data);
  } else {
    let str = '';
    for (let i = 0; i < data.length; i++) {
      str += String.fromCharCode(data[i]);
    }
    b64 = btoa(str);
  }
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

interface PushPayload {
  title: string;
  body: string;
  data: Record<string, unknown>;
}

function sanitizePushPayload(payload: PushPayload, hidePreviews = false): PushPayload {
  let body = payload.body;
  let title = payload.title;

  // PRD 6.12 NTF-3: Never include another person's calorie numbers in push notifications
  body = body.replace(/\b\d+(\.\d+)?\s*(kcal|calories|cals)\b/gi, 'logged meal');

  // If hide_previews is enabled and this is a chat message, hide the message text
  if (hidePreviews && payload.data?.type === 'chat_message') {
    title = payload.data.roomName ? String(payload.data.roomName) : 'New Message';
    body = 'New message received';
  }

  // Sanitize data payload: strip any raw nutritional/calorie keys that could have leaked
  const safeData: Record<string, unknown> = { ...(payload.data || {}) };
  delete safeData.calories;
  delete safeData.macros;
  delete safeData.calories_kcal;
  delete safeData.protein_g;
  delete safeData.carbs_g;
  delete safeData.fat_g;
  delete safeData.weight_kg;

  return {
    title,
    body,
    data: safeData,
  };
}

/**
 * Generates an OAuth2 access token for FCM HTTP v1 using the Google Service Account.
 */
async function getGoogleAccessToken(serviceAccount: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt > now + 60) {
    return cachedAccessToken.token;
  }

  const binaryKey = pemToBinary(serviceAccount.private_key);
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    binaryKey as unknown as BufferSource,
    {
      name: 'RSASSA-PKCS1-v1_5',
      hash: 'SHA-256',
    },
    false,
    ['sign'],
  );

  const header = { alg: 'RS256', typ: 'JWT' };
  const claims = {
    iss: serviceAccount.client_email,
    sub: serviceAccount.client_email,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedClaims = base64UrlEncode(JSON.stringify(claims));
  const unsignedToken = `${encodedHeader}.${encodedClaims}`;

  const signatureBuffer = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(unsignedToken),
  );

  const signedJwt = `${unsignedToken}.${base64UrlEncode(new Uint8Array(signatureBuffer))}`;

  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: signedJwt,
    }),
  });

  if (!tokenResponse.ok) {
    const errorBody = await tokenResponse.text();
    throw new Error(`Failed to fetch Google OAuth token: ${tokenResponse.status} ${errorBody}`);
  }

  const tokenData = await tokenResponse.json();
  cachedAccessToken = {
    token: tokenData.access_token,
    expiresAt: now + (tokenData.expires_in || 3600),
  };

  return cachedAccessToken.token;
}

/**
 * Sends a single push message to FCM HTTP v1.
 */
async function sendFcmMessage(
  accessToken: string,
  projectId: string,
  token: string,
  title: string,
  body: string,
  data: Record<string, unknown>,
): Promise<{ success: boolean; isInvalidToken: boolean; error?: string }> {
  // FCM data values must be strings
  const stringData: Record<string, string> = {};
  for (const [key, val] of Object.entries(data)) {
    if (val !== null && val !== undefined) {
      stringData[key] = typeof val === 'string' ? val : JSON.stringify(val);
    }
  }

  const fcmPayload = {
    message: {
      token,
      notification: {
        title,
        body,
      },
      data: stringData,
      android: {
        priority: 'HIGH',
        notification: {
          sound: 'default',
          channel_id: 'calipartner_default',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            badge: 1,
          },
        },
      },
    },
  };

  const url = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(fcmPayload),
  });

  if (res.ok) {
    return { success: true, isInvalidToken: false };
  }

  const errText = await res.text();
  let isInvalid = false;

  // Detect token invalidation (UNREGISTERED, INVALID_ARGUMENT, etc.)
  if (
    res.status === 404 ||
    res.status === 410 ||
    errText.includes('UNREGISTERED') ||
    errText.includes('INVALID_ARGUMENT') ||
    errText.includes('NOT_FOUND')
  ) {
    isInvalid = true;
  }

  return {
    success: false,
    isInvalidToken: isInvalid,
    error: `FCM error ${res.status}: ${errText}`,
  };
}

async function validWorkerSignature(req: Request, body: string, secret: string): Promise<boolean> {
  const timestamp = req.headers.get('x-push-worker-timestamp') ?? '';
  const signature = req.headers.get('x-push-worker-signature') ?? '';
  if (
    !/^\d{10}$/.test(timestamp) ||
    !/^[a-f0-9]{64}$/.test(signature) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 90
  )
    return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  return crypto.subtle.verify(
    'HMAC',
    key,
    new Uint8Array(signature.match(/../g)!.map((value) => parseInt(value, 16))),
    encoder.encode(`${timestamp}.${body}`),
  );
}

export interface SendPushDeps {
  fetcher?: typeof fetch;
  getEnv?: (key: string) => string | undefined;
  createSupabase?: typeof createClient;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_FALLBACK_TYPES = new Set([
  'room_state_change',
  'nudge',
  'room_invitation',
  'room_request',
]);
const IMMEDIATE_ROOM_NOTIFICATION_TYPES = EMAIL_FALLBACK_TYPES;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function buildNotificationEmail(
  title: string,
  body: string,
  nickname: string,
  data: Record<string, unknown>,
): { subject: string; html: string; text: string } {
  const cleanTitle = title.trim() || 'CaliPartner update';
  const cleanBody = body.trim();
  const isTakeOver = data?.action === 'take_over';
  const ctaLabel = isTakeOver ? 'Review ownership request' : 'Open CaliPartner';
  const roomId = typeof data?.room_id === 'string' ? data.room_id : '';
  const targetUrl = roomId
    ? `https://app.calipartner.site/room?room=${encodeURIComponent(roomId)}`
    : 'https://app.calipartner.site/room';

  const text = [
    `Hi ${nickname},`,
    '',
    cleanBody,
    '',
    `${ctaLabel}: ${targetUrl}`,
    '',
    '— CaliPartner',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#0E0B08; color:#F7F0E7; padding:24px; border-radius:16px; max-width:520px; margin:0 auto;">
      <p style="color:#F4B67D; font-size:12px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; margin:0 0 8px;">CALIPARTNER SQUAD</p>
      <h1 style="font-size:22px; margin:0 0 12px; color:#F7F0E7;">${escapeHtml(cleanTitle)}</h1>
      <p style="color:#C9BCAC; line-height:1.5; margin:0 0 16px;">Hi ${escapeHtml(nickname)},</p>
      <p style="color:#C9BCAC; line-height:1.5; margin:0 0 20px;">${escapeHtml(cleanBody)}</p>
      <a href="${escapeHtml(targetUrl)}" style="display:inline-block; background:#F4B67D; color:#1C1109; text-decoration:none; font-weight:700; padding:12px 20px; border-radius:999px;">${escapeHtml(ctaLabel)}</a>
      <p style="color:#9A8E7F; font-size:12px; margin:20px 0 0;">Open CaliPartner -> Squad to respond right away.</p>
    </div>
  `.trim();

  return { subject: cleanTitle, html, text };
}

async function sendEmailFallback(
  adminClient: SupabaseClient,
  item: {
    id: string;
    user_id: string;
    notification_type: string;
  },
  sanitized: PushPayload,
  getEnv: (key: string) => string | undefined,
  fetcher: typeof fetch,
): Promise<{ attempted: boolean; sent: boolean; error?: string }> {
  const resendApiKey = getEnv('RESEND_API_KEY')?.trim() || '';
  if (!resendApiKey || !EMAIL_FALLBACK_TYPES.has(item.notification_type)) {
    return { attempted: false, sent: false };
  }

  const { data: target, error: targetErr } = await adminClient.rpc(
    'get_notification_email_target',
    {
      p_user_id: item.user_id,
    },
  );
  if (targetErr || !target || typeof target !== 'object') {
    return {
      attempted: false,
      sent: false,
      error: targetErr?.message,
    };
  }

  const record = target as {
    email?: string | null;
    nickname?: string | null;
    pause_all?: boolean;
    room_requests_enabled?: boolean;
    nudge_enabled?: boolean;
  };
  if (!record.email || record.pause_all) {
    return { attempted: false, sent: false };
  }
  if (item.notification_type === 'nudge' && record.nudge_enabled === false) {
    return { attempted: false, sent: false };
  }
  if (
    (item.notification_type === 'room_state_change' ||
      item.notification_type === 'room_invitation' ||
      item.notification_type === 'room_request') &&
    record.room_requests_enabled === false
  ) {
    return { attempted: false, sent: false };
  }

  const rawFrom = getEnv('RESEND_FROM_EMAIL')?.trim() || '';
  const rawReplyTo = getEnv('RESEND_REPLY_TO')?.trim() || '';
  const isPersonalWebmail = /@(gmail|googlemail|yahoo|outlook|hotmail)\./i.test(rawFrom);
  const fromEmail =
    rawFrom && !isPersonalWebmail ? rawFrom : 'CaliPartner <hello@calipartner.site>';
  const replyToEmail = rawReplyTo || (isPersonalWebmail ? rawFrom : '');
  const nickname = record.nickname?.trim() || 'there';
  const emailContent = buildNotificationEmail(
    sanitized.title,
    sanitized.body,
    nickname,
    sanitized.data,
  );

  try {
    const emailRes = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `push-email-${item.id}`,
      },
      body: JSON.stringify({
        from: fromEmail,
        ...(replyToEmail ? { reply_to: replyToEmail } : {}),
        to: [record.email],
        subject: emailContent.subject,
        html: emailContent.html,
        text: emailContent.text,
      }),
    });

    if (!emailRes.ok) {
      const errBody = await emailRes.text();
      return {
        attempted: true,
        sent: false,
        error: `Resend error ${emailRes.status}: ${errBody}`,
      };
    }

    return { attempted: true, sent: true };
  } catch (err) {
    return {
      attempted: true,
      sent: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function handleSendPush(req: Request, deps: SendPushDeps = {}): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
  }
  const getEnv =
    deps.getEnv ?? ((key: string) => (typeof Deno !== 'undefined' ? Deno.env.get(key) : undefined));
  const fetcher = deps.fetcher ?? fetch;
  const makeClient = deps.createSupabase ?? createClient;

  const rawBody = await req.text();
  if (rawBody.length > 4096) return new Response('Request too large', { status: 413 });
  const serviceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  const workerSecret = getEnv('PUSH_WORKER_SECRET');
  let parsedBody: Record<string, unknown> = {};
  if (rawBody) {
    try {
      const candidate = JSON.parse(rawBody);
      if (candidate && typeof candidate === 'object') {
        parsedBody = candidate as Record<string, unknown>;
      }
    } catch {
      return new Response(JSON.stringify({ error: 'INVALID_JSON' }), { status: 400 });
    }
  }

  // Hosted runtimes can inject an internal database key that differs from the
  // project's external service-role JWT. A scoped worker credential also keeps
  // database administrator credentials out of scheduled HTTP requests.
  const workerAuthorized = workerSecret
    ? req.headers.get('x-push-worker-secret') === workerSecret ||
      (await validWorkerSignature(req, rawBody, workerSecret))
    : Boolean(serviceKey && req.headers.get('authorization') === `Bearer ${serviceKey}`);

  const requestedNotificationId =
    typeof parsedBody.notification_id === 'string' && UUID_RE.test(parsedBody.notification_id)
      ? parsedBody.notification_id
      : null;

  const authHeader = req.headers.get('authorization')?.trim() || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';

  if (!workerAuthorized && (!bearerToken || !requestedNotificationId)) {
    return new Response(JSON.stringify({ error: 'NOT_AUTHORIZED' }), { status: 401 });
  }

  try {
    const serviceAccountJson = getEnv('FIREBASE_SERVICE_ACCOUNT');
    let serviceAccount: ServiceAccount | null = null;
    if (serviceAccountJson) {
      try {
        serviceAccount = JSON.parse(serviceAccountJson);
      } catch (e) {
        console.error('Invalid FIREBASE_SERVICE_ACCOUNT json:', e);
      }
    }

    const hasFirebase = Boolean(
      serviceAccount?.private_key && serviceAccount.project_id && serviceAccount.client_email,
    );
    if (workerAuthorized && !hasFirebase) {
      return new Response(JSON.stringify({ error: 'FIREBASE_NOT_CONFIGURED' }), { status: 503 });
    }

    const supabaseUrl = getEnv('SUPABASE_URL') || '';
    const supabaseServiceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY') || '';
    const adminClient = makeClient(supabaseUrl, supabaseServiceKey);

    let scopedNotificationId = requestedNotificationId;
    if (!workerAuthorized) {
      const { data: callerData, error: callerErr } = await adminClient.auth.getUser(bearerToken);
      const callerId = callerData?.user?.id;
      if (callerErr || !callerId) {
        return new Response(JSON.stringify({ error: 'NOT_AUTHORIZED' }), { status: 401 });
      }
      const { data: targetItem, error: itemErr } = await adminClient
        .from('push_notification_queue')
        .select('id, user_id, notification_type, data, status')
        .eq('id', requestedNotificationId!)
        .maybeSingle();

      if (itemErr || !targetItem) {
        return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
      }
      const itemData = (targetItem.data ?? {}) as Record<string, unknown>;
      const roomId = typeof itemData.room_id === 'string' ? itemData.room_id : null;
      const fromUserId = typeof itemData.from_user_id === 'string' ? itemData.from_user_id : null;
      let isMember = false;
      if (roomId && UUID_RE.test(roomId)) {
        const { data: memberRow } = await adminClient
          .from('room_members')
          .select('user_id')
          .eq('room_id', roomId)
          .eq('user_id', callerId)
          .in('status', ['active', 'paused', 'locked'])
          .maybeSingle();
        isMember = Boolean(memberRow);
      }
      const allowedType = IMMEDIATE_ROOM_NOTIFICATION_TYPES.has(
        String(targetItem.notification_type),
      );
      if (!allowedType || (fromUserId !== callerId && !isMember)) {
        return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });
      }
      scopedNotificationId = targetItem.id;
    }

    if (!hasFirebase || !serviceAccount) {
      return new Response(JSON.stringify({ error: 'FIREBASE_NOT_CONFIGURED' }), { status: 503 });
    }

    const { limit = 50 } = parsedBody as { limit?: unknown };
    if (!Number.isInteger(limit) || (limit as number) < 1 || (limit as number) > 100) {
      return new Response(JSON.stringify({ error: 'INVALID_LIMIT' }), { status: 400 });
    }

    // 1. Fetch pending notifications from queue
    let baseQuery = adminClient.from('push_notification_queue').select('*').eq('status', 'pending');

    if (scopedNotificationId) {
      baseQuery = baseQuery.eq('id', scopedNotificationId);
    }

    const { data: queueItems, error: queueErr } = await baseQuery
      .order('created_at', { ascending: true })
      .limit(limit as number);
    if (queueErr) {
      return new Response(JSON.stringify({ error: queueErr.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!queueItems || queueItems.length === 0) {
      return new Response(
        JSON.stringify({ message: 'No pending push notifications to process', processed: 0 }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // 2. Real FCM HTTP v1 delivery (+ email fallback for critical squad notifications)
    let accessToken: string | null = null;
    const projectId = serviceAccount.project_id;
    const invalidTokens: string[] = [];
    let sentCount = 0;
    let emailSentCount = 0;
    let failedCount = 0;

    for (const item of queueItems) {
      if (
        item.notification_type === 'chat_message' &&
        !(await canDeliverChatPush(
          adminClient,
          item.user_id,
          item.room_id ?? item.data?.roomId,
          item.data?.messageId,
        ))
      ) {
        await adminClient
          .from('push_notification_queue')
          .update({ status: 'skipped', skip_reason: 'CHAT_ACCESS_REVOKED' })
          .eq('id', item.id);
        continue;
      }

      // Sanitize payload (safety & privacy check)
      const sanitized = sanitizePushPayload(
        {
          title: item.title,
          body: item.body,
          data: item.data || {},
        },
        false,
      );

      // Find devices for the recipient user
      const { data: devices } = await adminClient
        .from('devices')
        .select('fcm_token')
        .eq('user_id', item.user_id);

      let itemDelivered = false;
      let lastErrMsg = '';

      if (devices && devices.length > 0) {
        if (!accessToken) {
          accessToken = await getGoogleAccessToken(serviceAccount);
        }
        for (const device of devices) {
          const result = await sendFcmMessage(
            accessToken,
            projectId,
            device.fcm_token,
            sanitized.title,
            sanitized.body,
            sanitized.data,
          );

          if (result.success) {
            itemDelivered = true;
            sentCount++;
          } else {
            lastErrMsg = result.error || 'Failed to deliver';
            if (result.isInvalidToken) {
              invalidTokens.push(device.fcm_token);
            }
          }
        }
      }

      if (!itemDelivered) {
        const emailResult = await sendEmailFallback(adminClient, item, sanitized, getEnv, fetcher);
        if (emailResult.sent) {
          itemDelivered = true;
          emailSentCount++;
        } else if (emailResult.error) {
          lastErrMsg = emailResult.error;
        }
      }

      if (itemDelivered) {
        await adminClient
          .from('push_notification_queue')
          .update({
            status: 'sent',
            skip_reason: null,
            last_error: null,
            sent_at: new Date().toISOString(),
          })
          .eq('id', item.id);
      } else if (!devices || devices.length === 0) {
        if (lastErrMsg) {
          failedCount++;
          await adminClient
            .from('push_notification_queue')
            .update({
              status: 'failed',
              last_error: lastErrMsg,
              attempts: (item.attempts || 0) + 1,
            })
            .eq('id', item.id);
        } else {
          await adminClient
            .from('push_notification_queue')
            .update({ status: 'skipped', skip_reason: 'no_devices' })
            .eq('id', item.id);
        }
      } else {
        failedCount++;
        await adminClient
          .from('push_notification_queue')
          .update({
            status: 'failed',
            last_error: lastErrMsg,
            attempts: (item.attempts || 0) + 1,
          })
          .eq('id', item.id);
      }
    }

    // 3. Token cleanup: remove invalid tokens from the database immediately
    if (invalidTokens.length > 0) {
      const { data: cleaned } = await adminClient.rpc('remove_invalid_device_tokens', {
        p_tokens: invalidTokens,
      });
      console.log(`Cleaned up ${cleaned} invalid FCM tokens from devices table.`);
    }

    return new Response(
      JSON.stringify({
        success: true,
        sent: sentCount,
        email_sent: emailSentCount,
        failed: failedCount,
        invalid_tokens_cleaned: invalidTokens.length,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Error in send-push Edge Function:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

if (import.meta.main) {
  Deno.serve((req) => handleSendPush(req));
}
