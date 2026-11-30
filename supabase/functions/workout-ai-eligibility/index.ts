import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3';
import { addCooldownMonths } from '../_shared/workoutAiEngine.ts';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

const reply = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers });

export async function handleEligibility(
  req: Request,
  dependencies: { admin?: SupabaseClient } = {},
) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });

  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'UNAUTHENTICATED' });

  try {
    const admin =
      dependencies.admin ??
      createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData?.user) return reply(401, { error: 'UNAUTHENTICATED' });

    const user = authData.user;
    const userId = user.id;
    const isOwnerTestBypass = user.email?.toLowerCase() === 'shibajyoti.maity06@gmail.com';

    const [profileRes, screeningRes, aiStateRes, entitlementRes, activePlanRes, freeProgRes] =
      await Promise.all([
        admin.from('profiles').select('date_of_birth').eq('id', userId).maybeSingle(),
        admin
          .from('health_screening')
          .select(
            'pregnant_or_breastfeeding,has_diabetes_or_medication,has_eating_disorder_history',
          )
          .eq('user_id', userId)
          .maybeSingle(),
        admin.from('ai_plan_state').select('*').eq('user_id', userId).maybeSingle(),
        admin.from('entitlements').select('*').eq('user_id', userId).maybeSingle(),
        admin
          .from('user_workout_plans')
          .select('id, source')
          .eq('user_id', userId)
          .eq('status', 'active')
          .limit(1)
          .maybeSingle(),
        admin
          .from('user_program_unlocks')
          .select('id')
          .eq('user_id', userId)
          .eq('source', 'pro_free')
          .is('revoked_at', null)
          .limit(1)
          .maybeSingle(),
      ]);

    const dob = profileRes.data?.date_of_birth;
    const screening = screeningRes.data;
    const aiState = aiStateRes.data;
    const entitlement = entitlementRes.data;

    // Projected next available at (now + 3 months) for S31 warning display
    const projected_next_available_at = addCooldownMonths(new Date()).toISOString();
    const previews_used = aiState?.previews_used ?? 0;
    const next_available_at = aiState?.next_available_at ?? null;
    const retries_remaining = aiState?.retries_remaining ?? (activePlanRes.data ? 1 : 1);
    const rebuild_credits = aiState?.rebuild_credits ?? 0;
    const total_weeks = aiState?.total_weeks ?? 12;
    const current_week = aiState?.current_week ?? 1;
    const has_active_plan = Boolean(activePlanRes.data);

    // 0. Pro Subscription Check (AI Plan requires Pro, except owner test bypass)
    const isPro =
      isOwnerTestBypass ||
      Boolean(
        entitlement &&
        entitlement.tier === 'pro' &&
        (['active', 'paid', 'grace'].includes(entitlement.status) ||
          (entitlement.status === 'trial' &&
            (!entitlement.period_end || new Date(entitlement.period_end).getTime() > Date.now())) ||
          (entitlement.period_end &&
            new Date(entitlement.period_end).getTime() > Date.now() &&
            !['expired', 'revoked', 'refunded'].includes(entitlement.status))),
      );

    const free_program_available = isPro && !freeProgRes.data;
    const baseMeta = {
      retries_remaining,
      rebuild_credits,
      total_weeks,
      current_week,
      free_program_available,
      has_active_plan,
    };

    if (!isPro) {
      return reply(200, {
        eligible: false,
        reason: 'pro_required',
        state: 'locked',
        next_available_at,
        previews_used,
        projected_next_available_at,
        ...baseMeta,
      });
    }

    // 1. Check Age (18+)
    if (!dob) {
      return reply(200, {
        eligible: false,
        reason: 'profile_incomplete',
        state: 'never',
        next_available_at,
        previews_used,
        projected_next_available_at,
        ...baseMeta,
      });
    }

    const birthDate = new Date(dob);
    const today = new Date();
    let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
    const m = today.getUTCMonth() - birthDate.getUTCMonth();
    if (m < 0 || (m === 0 && today.getUTCDate() < birthDate.getUTCDate())) {
      age--;
    }

    if (age < 18) {
      return reply(200, {
        eligible: false,
        reason: 'age',
        state: 'locked',
        next_available_at,
        previews_used,
        projected_next_available_at,
        ...baseMeta,
      });
    }

    // 2. Check Health Screening
    if (!screening) {
      return reply(200, {
        eligible: false,
        reason: 'profile_incomplete',
        state: 'never',
        next_available_at,
        previews_used,
        projected_next_available_at,
        ...baseMeta,
      });
    }

    if (
      screening.pregnant_or_breastfeeding ||
      screening.has_diabetes_or_medication ||
      screening.has_eating_disorder_history
    ) {
      return reply(200, {
        eligible: false,
        reason: 'health',
        state: 'locked',
        next_available_at,
        previews_used,
        projected_next_available_at,
        ...baseMeta,
      });
    }

    // 3. Cooldown check (Bypassed for test owner or when free retries/rebuild credits remain)
    const canBypassCooldown = retries_remaining > 0 || rebuild_credits > 0;
    if (!isOwnerTestBypass && next_available_at && !canBypassCooldown) {
      const unlockTime = new Date(next_available_at).getTime();
      if (unlockTime > Date.now()) {
        return reply(200, {
          eligible: false,
          reason: 'cooldown',
          state: 'locked',
          next_available_at,
          previews_used,
          projected_next_available_at,
          ...baseMeta,
        });
      }
    }

    // Unlocked / Ready state vs Never state
    const state = next_available_at ? 'ready' : 'never';
    return reply(200, {
      eligible: true,
      reason: null,
      state,
      next_available_at: isOwnerTestBypass ? null : next_available_at,
      previews_used,
      projected_next_available_at,
      ...baseMeta,
    });
  } catch (err) {
    return reply(500, { error: 'INTERNAL_ERROR', details: String(err) });
  }
}

if (import.meta.main) {
  Deno.serve((req) => handleEligibility(req));
}
