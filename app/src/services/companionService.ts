import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import type { CompanionId, CompanionState } from '@calipartner/core';
import { getSupabase } from '@/lib/supabase';
import { isDirectApk } from '@/lib/directApk';
import { t } from '@/i18n';
import { BUNDLED_EMBER_CLIPS, COMPANION_MANIFEST, getCompanionClipMeta } from './companionAssets';

function generateUuid(): string {
  const c = (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export interface MyCompanionState {
  selectedCompanion: CompanionId;
  showCompanion: boolean;
  unlockedCompanions: CompanionId[];
}

export interface SquadLeaderboardMember {
  user_id: string;
  nickname: string;
  username: string;
  is_self: boolean;
  xp_total: number;
  xp_week: number;
}

export interface SquadCharacterState {
  room_id: string;
  room_name: string;
  companion_id: CompanionId;
  companion_name: string;
  is_host: boolean;
  member_count: number;
  xp_total: number;
  level: number;
  xp_in_level: number;
  xp_to_next_level: number;
  squad_streak_days: number;
  member_xp_leaderboard: SquadLeaderboardMember[];
}

export interface GlobalSquadLeaderboardEntry {
  room_id: string;
  room_name: string;
  companion_id: CompanionId;
  companion_name: string;
  xp_total: number;
  level: number;
  squad_streak_days: number;
  member_count: number;
  is_my_squad: boolean;
}

export type DiscoverableSquadGoal = 'cut' | 'maintain' | 'bulk' | 'build' | 'run';
export type DiscoverableSquadTime = 'morning' | 'evening' | 'weekends' | 'either';

export interface DiscoverableSquadSummary {
  id: string;
  name: string;
  companion_id: CompanionId;
  companion_name: string;
  level: number;
  xp_total: number;
  created_at: string;
  browse_goal: DiscoverableSquadGoal | null;
  browse_time: DiscoverableSquadTime;
  browse_languages: string[];
  browse_bio: string;
  member_count: number;
  member_cap: number;
  activity_label: string;
  has_pending_request: boolean;
}

export interface SquadJoinRequestItem {
  id: string;
  user_id: string;
  nickname: string;
  goal_band: string;
  preferred_time: string;
  age_band: string;
  created_at: string;
}

export interface SquadJoinInboxState {
  room_id: string;
  is_discoverable: boolean;
  browse_goal: DiscoverableSquadGoal | null;
  browse_time: DiscoverableSquadTime;
  browse_languages: string[];
  browse_bio: string;
  requests: SquadJoinRequestItem[];
}

const SIGNED_STATES: CompanionState[] = ['idle', 'water', 'steps', 'run'];

const memoryRemoteUrls = new Map<string, { url: string; expiresAt: number }>();

function normalizeCompanionId(value: unknown): CompanionId {
  if (value === 'marlo' || value === 'bean' || value === 'ember') return value;
  return 'ember';
}

function parseCompanionStatePayload(raw: unknown): MyCompanionState {
  const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const unlocked = Array.isArray(row.unlocked_companions)
    ? row.unlocked_companions
        .map((item) => normalizeCompanionId(item))
        .filter((v, idx, arr) => arr.indexOf(v) === idx)
    : (['ember'] as CompanionId[]);
  if (!unlocked.includes('ember')) unlocked.unshift('ember');
  return {
    selectedCompanion: normalizeCompanionId(row.selected_companion),
    showCompanion: row.show_companion !== false,
    unlockedCompanions: unlocked,
  };
}

export async function fetchMyCompanionState(): Promise<MyCompanionState> {
  const { data, error } = await getSupabase().rpc('get_my_companion_state');
  if (error) {
    throw new Error(error.message || t('companionsV1.loadError'));
  }
  return parseCompanionStatePayload(data);
}

export async function updateMyCompanionPreferences(input: {
  selectedCompanion?: CompanionId;
  showCompanion?: boolean;
}): Promise<MyCompanionState> {
  const { data, error } = await getSupabase().rpc('set_my_companion_preferences', {
    p_selected_companion: input.selectedCompanion ?? null,
    p_show_companion: input.showCompanion ?? null,
  });
  if (error) {
    throw new Error(error.message || t('companionsV1.saveError'));
  }
  return parseCompanionStatePayload(data);
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string | null> {
  const subtle = (globalThis as unknown as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle;
  if (!subtle) return null;
  try {
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    const digest = await subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

function getCacheDirectory(): Directory {
  const versionFolder = `v${COMPANION_MANIFEST.version}`;
  const dir = new Directory(Paths.document, 'companions', versionFolder);
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function getCachedCompanionFile(
  character: 'marlo' | 'bean',
  state: CompanionState,
): File | null {
  if (Platform.OS === 'web') return null;
  try {
    const dir = getCacheDirectory();
    const file = new File(dir, `${character}_${state}.mp4`);
    return file.exists ? file : null;
  } catch {
    return null;
  }
}

async function verifyCachedChecksum(
  file: File,
  character: CompanionId,
  state: CompanionState,
): Promise<boolean> {
  const expectedSha = getCompanionClipMeta(character, state).sha256;
  if (!expectedSha) return file.exists;
  try {
    const bytes = await file.bytes();
    if (!bytes || bytes.byteLength === 0) return false;
    const actualSha = await computeSha256Hex(bytes);
    if (actualSha && actualSha !== expectedSha) {
      file.delete();
      return false;
    }
    return true;
  } catch {
    return file.exists;
  }
}

export async function prefetchCompanionAssets(
  character: CompanionId,
  options: { preview?: boolean } = {},
): Promise<Partial<Record<CompanionState, string>>> {
  if (character === 'ember') return {};

  // Check offline cache first on native so unlocked characters work offline
  const resolved: Partial<Record<CompanionState, string>> = {};
  const missing: CompanionState[] = [];
  if (Platform.OS !== 'web') {
    for (const state of SIGNED_STATES) {
      const existing = getCachedCompanionFile(character, state);
      if (existing && (await verifyCachedChecksum(existing, character, state))) {
        resolved[state] = existing.uri;
      } else {
        missing.push(state);
      }
    }
    if (missing.length === 0) {
      return resolved;
    }
  } else {
    const now = Date.now();
    for (const state of SIGNED_STATES) {
      const hit = memoryRemoteUrls.get(`${character}:${state}:v${COMPANION_MANIFEST.version}`);
      if (hit && hit.expiresAt > now) {
        resolved[state] = hit.url;
      } else {
        missing.push(state);
      }
    }
    if (missing.length === 0) {
      return resolved;
    }
  }

  const { data, error } = await getSupabase().functions.invoke<{
    version: number;
    companionId: CompanionId;
    owned: boolean;
    files: Record<CompanionState, string>;
  }>('companion-assets', {
    body: {
      companionId: character,
      preview: Boolean(options.preview),
    },
  });

  if (error || !data?.files) {
    return resolved;
  }

  if (Platform.OS === 'web') {
    const rawTtl = (data as unknown as { expiresInSeconds?: number }).expiresInSeconds;
    const ttlSeconds = typeof rawTtl === 'number' ? Math.max(60, rawTtl) : 600;
    const expiresAt = Date.now() + Math.max(30, ttlSeconds - 60) * 1000;
    for (const state of SIGNED_STATES) {
      const signed = data.files[state];
      if (signed) {
        memoryRemoteUrls.set(`${character}:${state}:v${data.version}`, {
          url: signed,
          expiresAt,
        });
        resolved[state] = signed;
      }
    }
    return resolved;
  }

  const dir = getCacheDirectory();
  for (const state of missing) {
    const signedUrl = data.files[state];
    if (!signedUrl) continue;
    try {
      const targetFile = new File(dir, `${character}_${state}.mp4`);
      const downloaded = await File.downloadFileAsync(signedUrl, targetFile, { idempotent: true });
      if (await verifyCachedChecksum(downloaded, character, state)) {
        resolved[state] = downloaded.uri;
      } else {
        resolved[state] = signedUrl;
      }
    } catch {
      resolved[state] = signedUrl;
    }
  }

  return resolved;
}

export async function resolveCompanionVideoSource(
  character: CompanionId,
  state: CompanionState,
  options: { preview?: boolean } = {},
): Promise<number | string | null> {
  if (character === 'ember') {
    return BUNDLED_EMBER_CLIPS[state] ?? BUNDLED_EMBER_CLIPS.idle;
  }

  const existing = getCachedCompanionFile(character, state);
  if (existing && (await verifyCachedChecksum(existing, character, state))) {
    return existing.uri;
  }

  const memHit = memoryRemoteUrls.get(`${character}:${state}:v${COMPANION_MANIFEST.version}`);
  if (memHit && memHit.expiresAt > Date.now()) {
    return memHit.url;
  }

  const prefetched = await prefetchCompanionAssets(character, options);
  return prefetched[state] ?? null;
}

export async function purchaseCompanion(
  character: 'marlo' | 'bean',
  isPro: boolean,
): Promise<{ status: 'paid' | 'redirected' | 'pending' | 'cancelled' | 'refunded' }> {
  if (Platform.OS !== 'web') {
    if (isDirectApk()) {
      throw new Error(t('workoutsV1.nativeStorePurchaseHint'));
    }
    const targetProductId = `companion_${character}`;
    const PurchasesModule = await import('react-native-purchases');
    const Purchases = PurchasesModule.default;
    const { initPurchases, purchasePackage, purchaseStoreProduct } =
      await import('./subscriptionService');
    const { getLocalSessionUserId } = await import('@/lib/localAuth');
    const activeUserId = await getLocalSessionUserId(getSupabase());
    if (!activeUserId) {
      throw new Error(t('fixes.signInPayment'));
    }
    if (!(await initPurchases(activeUserId))) {
      throw new Error(t('fixes.storeNotReady'));
    }
    const offerings = await Purchases.getOfferings();
    const allPkgs = Object.values(offerings.all ?? {}).flatMap((o) => o.availablePackages ?? []);
    const pkg =
      allPkgs.find((p) => p.product?.identifier === targetProductId) ??
      (offerings.current?.availablePackages ?? []).find(
        (p) => p.product?.identifier === targetProductId,
      );

    let purchasedId = '';
    try {
      if (pkg) {
        const result = await purchasePackage(pkg);
        purchasedId = result.productIdentifier;
      } else {
        const products = await Purchases.getProducts(
          [targetProductId],
          PurchasesModule.PRODUCT_CATEGORY.NON_SUBSCRIPTION,
        );
        const storeProduct = products.find((p) => p.identifier === targetProductId);
        if (!storeProduct) {
          throw new Error(t('companionsV1.storeProductMissing'));
        }
        const result = await purchaseStoreProduct(storeProduct);
        purchasedId = result.productIdentifier;
      }
    } catch (err) {
      const userCancelled = Boolean(
        err &&
        typeof err === 'object' &&
        'userCancelled' in err &&
        (err as { userCancelled?: unknown }).userCancelled === true,
      );
      if (userCancelled) return { status: 'cancelled' };
      throw err;
    }

    if (purchasedId !== targetProductId) {
      return { status: 'cancelled' };
    }

    // Wait briefly for RevenueCat webhook to write user_companion_unlocks before returning paid.
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      const next = await fetchMyCompanionState().catch(() => null);
      if (next?.unlockedCompanions.includes(character)) {
        await prefetchCompanionAssets(character).catch(() => {});
        return { status: 'paid' };
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    return { status: 'pending' };
  }

  const {
    fetchWorkoutCommerceCatalog,
    getWorkoutCommerceOrderStatus,
    startWorkoutCommerceCheckout,
  } = await import('./workoutCommerceService');
  const catalog = await fetchWorkoutCommerceCatalog({
    isPro,
    freeProgramAvailable: false,
  });
  const quote = catalog.companions?.find((c) => c.id === character);
  const currency = quote?.currency ?? catalog.currency;
  const amount = quote?.amount ?? (currency === 'INR' ? 19900 : 400);
  const requestId = generateUuid();

  const status = await startWorkoutCommerceCheckout({
    kind: 'companion_unlock',
    targetId: character,
    amount,
    currency,
    provider: catalog.provider,
    requestId,
  });

  if (status === 'pending') {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const current = await getWorkoutCommerceOrderStatus(requestId).catch(() => 'pending');
      if (current === 'paid') {
        await prefetchCompanionAssets(character).catch(() => {});
        return { status: 'paid' };
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  if (status === 'paid') {
    await prefetchCompanionAssets(character).catch(() => {});
  }

  return { status };
}

export async function restoreCompanionPurchases(): Promise<MyCompanionState> {
  if (Platform.OS !== 'web' && !isDirectApk()) {
    const { initPurchases, restorePurchases } = await import('./subscriptionService');
    const { getLocalSessionUserId } = await import('@/lib/localAuth');
    const activeUserId = await getLocalSessionUserId(getSupabase());
    if (!activeUserId) throw new Error(t('fixes.signInPayment'));
    if (!(await initPurchases(activeUserId))) throw new Error(t('fixes.storeNotReady'));
    await restorePurchases();
  }
  return fetchMyCompanionState();
}

export async function setRoomCompanion(
  roomId: string,
  companionId: CompanionId,
  companionName?: string | null,
): Promise<{ room_id: string; companion_id: CompanionId; companion_name: string }> {
  const { data, error } = await getSupabase().rpc('set_room_companion', {
    p_room_id: roomId,
    p_companion_id: companionId,
    p_companion_name: companionName ?? null,
  });
  if (error) {
    throw new Error(error.message || t('companionsV1.saveError'));
  }
  return data as { room_id: string; companion_id: CompanionId; companion_name: string };
}

export async function fetchSquadCharacterState(roomId: string): Promise<SquadCharacterState> {
  const { data, error } = await getSupabase().rpc('get_squad_character_state', {
    p_room_id: roomId,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return data as SquadCharacterState;
}

export async function fetchGlobalSquadLeaderboard(
  limit = 25,
): Promise<GlobalSquadLeaderboardEntry[]> {
  const { data, error } = await getSupabase().rpc('get_global_squad_xp_leaderboard', {
    p_limit: limit,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return Array.isArray(data) ? (data as GlobalSquadLeaderboardEntry[]) : [];
}

export async function updateSquadDiscoverability(input: {
  roomId: string;
  isDiscoverable: boolean;
  goal?: DiscoverableSquadGoal | null;
  preferredTime?: DiscoverableSquadTime | null;
  languages?: string[] | null;
  bio?: string | null;
}): Promise<{ room_id: string; is_discoverable: boolean }> {
  const { data, error } = await getSupabase().rpc('set_room_discoverability', {
    p_room_id: input.roomId,
    p_is_discoverable: input.isDiscoverable,
    p_goal: input.goal ?? null,
    p_preferred_time: input.preferredTime ?? null,
    p_languages: input.languages ?? null,
    p_bio: input.bio ?? null,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return data as { room_id: string; is_discoverable: boolean };
}

export async function fetchDiscoverableSquads(filters: {
  goal?: DiscoverableSquadGoal | null;
  preferredTime?: DiscoverableSquadTime | null;
  language?: string | null;
}): Promise<DiscoverableSquadSummary[]> {
  const { data, error } = await getSupabase().rpc('browse_discoverable_squads', {
    p_goal: filters.goal ?? null,
    p_preferred_time: filters.preferredTime ?? null,
    p_language: filters.language ?? null,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return Array.isArray(data) ? (data as DiscoverableSquadSummary[]) : [];
}

export async function requestToJoinDiscoverableSquad(
  roomId: string,
): Promise<{ status: string; request_id: string }> {
  const { data, error } = await getSupabase().rpc('request_to_join_squad', {
    p_room_id: roomId,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return data as { status: string; request_id: string };
}

export async function fetchSquadJoinInbox(roomId: string): Promise<SquadJoinInboxState> {
  const { data, error } = await getSupabase().rpc('get_squad_join_requests', {
    p_room_id: roomId,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return data as SquadJoinInboxState;
}

export async function respondToSquadJoinRequest(
  requestId: string,
  accept: boolean,
): Promise<{ status: 'accepted' | 'declined'; room_id: string; user_id?: string }> {
  const { data, error } = await getSupabase().rpc('respond_to_squad_join_request', {
    p_request_id: requestId,
    p_accept: accept,
  });
  if (error) {
    throw new Error(error.message || t('common.errorBody'));
  }
  return data as { status: 'accepted' | 'declined'; room_id: string; user_id?: string };
}
