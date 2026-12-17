import { testRoles, testAuthSchema } from './test_db_bootstrap.mjs';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { readFile, readdir } from 'node:fs/promises';
import { runPairInvitePreviewTests } from './pair_invite_preview_cases.mjs';
import {
  seedActivityRetirementHistory,
  runActivityRetirementTests,
} from './activity_retirement_cases.mjs';
const db = new PGlite({ extensions: { citext } });
await db.exec(testRoles + '\n' + testAuthSchema);
let migrations = 0;
for (const f of (await readdir('supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
  try {
    if (f === '20261029000031_retire_focus_time.sql') await seedActivityRetirementHistory(db);
    if (f === '20261118000002_subscription_terms.sql') {
      const { runCardlessTrialTests } = await import('./cardless_trial_cases.mjs');
      await runCardlessTrialTests(db);
    }
    if (f === '20261118000002_subscription_terms.sql') {
      const { runRazorpayBillingTests } = await import('./razorpay_billing_cases.mjs');
      await runRazorpayBillingTests(db);
    }
    if (f === '20261118000002_subscription_terms.sql') {
      const { runBillingGoalTests } = await import('./billing_goal_cases.mjs');
      await runBillingGoalTests(db);
    }
    if (f === '20261215000001_pause_feed.sql') {
      // Exercise the archived feature with its original grants before testing the lock.
      const { runFeedTests } = await import('./feed_cases.mjs');
      await runFeedTests(db);
    }
    if (f === '20261217000001_squad_contacts_and_direct_messaging.sql') {
      // Verify the old grants on their own schema and exercise the upgrade with populated rows.
      const { runFriendSharingTests } = await import('./friend_sharing_cases.mjs');
      await runFriendSharingTests(db);
      const { runFriendTests } = await import('./friends_cases.mjs');
      await runFriendTests(db);
      const { runSocialDiscoveryTests } = await import('./social_discovery_cases.mjs');
      await runSocialDiscoveryTests(db);

      await db.exec("reset role;select set_config('request.jwt.claims','',false)");
    }
    await db.exec(await readFile(`supabase/migrations/${f}`, 'utf8'));
    migrations++;
  } catch (error) {
    throw new Error(`Migration ${f}: ${error.message}`, { cause: error });
  }
}
console.log(`Database migrations: ${migrations} passed`);
const { rows: unprotected } =
  await db.query(`select c.relname from pg_class c where c.relnamespace='public'::regnamespace
and c.relkind in ('r','p') and (not c.relrowsecurity or not exists(select from pg_policy p where p.polrelid=c.oid))`);
if (unprotected.length)
  throw new Error(
    'Missing RLS or explicit policy on ' + unprotected.map((x) => x.relname).join(', '),
  );
console.log('PASS All public tables enable RLS and have an explicit policy');
const { runRoomTests } = await import('./rooms_v3_cases.mjs');
try {
  const { runSubscriptionAndReferralReleaseTests } =
    await import('./subscription_release_cases.mjs');
  await runSubscriptionAndReferralReleaseTests(db);
  const { runProgressLaunchTests } = await import('./progress_launch_cases.mjs');
  await runProgressLaunchTests(db);
  const { runLaunchHardeningTests } = await import('./launch_hardening_cases.mjs');
  await runLaunchHardeningTests(db);
  const { runCardioSessionTests } = await import('./cardio_session_cases.mjs');
  await runCardioSessionTests(db);
  const { runAiMonthlyAllowanceTests } = await import('./ai_monthly_allowance_cases.mjs');
  await runAiMonthlyAllowanceTests(db);
  const { runWeightHistoryTests } = await import('./weight_history_cases.mjs');
  await runWeightHistoryTests(db);
  const { runWorkoutRoutineTests } = await import('./workout_routine_cases.mjs');
  await runWorkoutRoutineTests(db);
  const { runMacroBoundsTests } = await import('./macro_bounds_cases.mjs');
  await runMacroBoundsTests(db);
  const { runPersonalisedDayTests } = await import('./personalised_day_cases.mjs');
  await runPersonalisedDayTests(db);
  const { runWeeklyHabitTests } = await import('./weekly_habit_cases.mjs');
  await runWeeklyHabitTests(db);
  const { runBlueprintReviewTests } = await import('./blueprint_review_cases.mjs');
  await runBlueprintReviewTests(db);
  const { runSquadRenameTests } = await import('./squad_rename_cases.mjs');
  await runSquadRenameTests(db);
  const { runFoodLibraryTests } = await import('./food_library_cases.mjs');
  await runFoodLibraryTests(db);
  const { runWeeklyPlanTests } = await import('./weekly_plan_cases.mjs');
  await runWeeklyPlanTests(db);
  const { runFastingAccessTests } = await import('./fasting_access_cases.mjs');
  await runFastingAccessTests(db);
  const { runSuppliedFoodTests } = await import('./supplied_food_cases.mjs');
  await runSuppliedFoodTests(db);
  const { runCoachMealTests } = await import('./coach_meal_cases.mjs');
  await runCoachMealTests(db);
  const { runSquadRevisionTests } = await import('./squad_revision_cases.mjs');
  await runSquadRevisionTests(db);
  const { runOnlineSaveTests } = await import('./online_saves_cases.mjs');
  await runOnlineSaveTests(db);
  const { runSquadCheckInTests } = await import('./squad_check_in_cases.mjs');
  await runSquadCheckInTests(db);
  const { runRoomUsabilityTests } = await import('./room_usability_cases.mjs');
  await runRoomUsabilityTests(db);
  await runActivityRetirementTests(db);
  const { runCommunityLimitTests } = await import('./community_limit_cases.mjs');
  await runCommunityLimitTests(db);
  const { runRoomMatrixTests } = await import('./room_matrix_cases.mjs');
  await runRoomMatrixTests(db);
  const { runChatConcurrencyTests } = await import('./chat_concurrency_cases.mjs');
  await runChatConcurrencyTests(db);
  await runPairInvitePreviewTests(db);
  const { runLoggingSettingsTests } = await import('./logging_settings_cases.mjs');
  await runLoggingSettingsTests(db);
  await runRoomTests(db);
  const { runFoodCaptureTests } = await import('./food_capture_cases.mjs');
  await runFoodCaptureTests(db);
  const { runPushDeliveryTests } = await import('./push_delivery_cases.mjs');
  await runPushDeliveryTests(db);
  const { runScanRepairTests } = await import('./scan_repair_cases.mjs');
  await runScanRepairTests(db);
  const { runPaidFeatureTests } = await import('./paid_feature_cases.mjs');
  await runPaidFeatureTests(db);
  const { runLiveBillingTransitionTests } = await import('./live_billing_transition_cases.mjs');
  await runLiveBillingTransitionTests(db);
  const { runRoomRepairTests } = await import('./room_repair_cases.mjs');
  await runRoomRepairTests(db);
  const { runChatAccessTests } = await import('./chat_access_cases.mjs');
  await runChatAccessTests(db);
  const { runSnapshotRepairTests } = await import('./room_snapshot_repair_cases.mjs');
  await runSnapshotRepairTests(db);
  const { runChallengeTests } = await import('./challenges_cases.mjs');
  await runChallengeTests(db);
  const { runWorkoutProgramsTests } = await import('./workout_programs_cases.mjs');
  await runWorkoutProgramsTests(db);
  const { runPartnerFinderAndDmTests } = await import('./partner_finder_dm_cases.mjs');
  await runPartnerFinderAndDmTests(db);
  const { runSquadTrialLifecycleTests } = await import('./squad_trial_lifecycle_cases.mjs');
  await runSquadTrialLifecycleTests(db);
  const { runPaidTrialReleaseTests } = await import('./paid_trial_release_cases.mjs');
  await runPaidTrialReleaseTests(db);
  const { runCompanionsAndSquadXpTests } = await import('./companions_and_squad_xp_cases.mjs');
  await runCompanionsAndSquadXpTests(db);
} finally {
  await db.close();
}
