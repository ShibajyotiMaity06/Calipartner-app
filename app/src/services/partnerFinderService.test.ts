import { beforeEach, expect, it, vi } from 'vitest';
import { likePartnerCandidate } from './partnerFinderService';
const api = vi.hoisted(() => ({
  inbox: vi.fn(),
  respond: vi.fn(),
  send: vi.fn(),
  thread: vi.fn(),
  refresh: vi.fn(),
  db: {},
}));
vi.mock('@/db', () => ({ getDb: async () => api.db }));
vi.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));
vi.mock('./friendsService', () => ({
  loadFriendInbox: api.inbox,
  respondFriendRequest: api.respond,
  sendFriendRequest: api.send,
}));
vi.mock('./directMessageService', () => ({ getOrCreateDirectThread: api.thread }));
vi.mock('./requestInboxEvents', () => ({ invalidateRequestInboxes: api.refresh }));
beforeEach(() => {
  vi.resetAllMocks();
  api.thread.mockResolvedValue('thread');
});
it('accepts an incoming request by its request ID and refreshes the list even when chat is unavailable', async () => {
  api.inbox.mockResolvedValue({
    data: { incoming: [{ id: 'friend', request_id: 'request' }], friends: [] },
  });
  api.thread.mockRejectedValueOnce(new Error('offline'));
  await expect(likePartnerCandidate('me', 'friend')).resolves.toEqual({
    matched: true,
    threadId: null,
  });
  expect(api.respond).toHaveBeenCalledWith(api.db, 'me', 'request', 'accept');
  expect(api.send).not.toHaveBeenCalled();
  expect(api.refresh).toHaveBeenCalledOnce();
});
it('does not send a second request to someone already accepted', async () => {
  api.inbox.mockResolvedValue({ data: { incoming: [], friends: [{ id: 'friend' }] } });
  await expect(likePartnerCandidate('me', 'friend')).resolves.toEqual({
    matched: true,
    threadId: 'thread',
  });
  expect(api.send).not.toHaveBeenCalled();
});
it('keeps a pending request out of chat and never sends on an inbox read failure', async () => {
  api.inbox
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ data: { incoming: [], friends: [] } });
  await expect(likePartnerCandidate('me', 'friend')).rejects.toThrow('offline');
  expect(api.send).not.toHaveBeenCalled();
  api.send.mockResolvedValue({ data: { status: 'pending' } });
  await expect(likePartnerCandidate('me', 'friend')).resolves.toEqual({
    matched: false,
    threadId: null,
  });
  expect(api.thread).not.toHaveBeenCalled();
  expect(api.refresh).toHaveBeenCalledOnce();
});
