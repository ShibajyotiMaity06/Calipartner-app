import { describe, expect, it, vi } from 'vitest';
import type { SocialDb, SocialClient } from './socialProfileService';
import {
  blockSocialProfile,
  reportSocialProfile,
  loadSocialProfile,
  browseSocialProfiles,
} from './socialProfileService';
const db: SocialDb = {
  runAsync: vi.fn(),
  getAllAsync: async () => [],
  getFirstAsync: async () => null,
};
function client() {
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) },
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
  };
}
describe('online social requests', () => {
  it('never sends or reads on behalf of another account', async () => {
    const api = client();
    await expect(blockSocialProfile(db, 'other', 'person', api)).rejects.toThrow('NOT_AUTHORIZED');
    await expect(loadSocialProfile(db, api, 'other', 'friend', true)).rejects.toThrow(
      'NOT_AUTHORIZED',
    );
    expect(api.rpc).not.toHaveBeenCalled();
  });
  it('does not serve a disconnected social read as a successful response', async () => {
    const api = client();
    await expect(browseSocialProfiles(db, api, 'owner', false, 'cut')).rejects.toThrow(
      'NETWORK_UNAVAILABLE',
    );
    expect(api.rpc).not.toHaveBeenCalled();
  });
  it('submits reports through the privacy checked RPC with a UUID', async () => {
    const api = client();
    await reportSocialProfile(db, 'owner', 'friend', 'spam', 'detail', api);
    expect(api.rpc).toHaveBeenCalledWith(
      'report_social_profile',
      expect.objectContaining({
        p_actor_id: 'owner',
        p_target_id: 'friend',
        p_reason: 'spam',
        p_details: 'detail',
      }),
    );
  });
});
