import { assertEquals } from 'jsr:@std/assert';
import { handleCompanionAssets } from './index.ts';

Deno.test(
  'handleCompanionAssets signs R2 URLs on unlock or preview and denies unowned non-preview',
  async () => {
    const mockClient = (unlocked: boolean) =>
      (() => ({
        auth: {
          getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }),
        },
        from: (table: string) => ({
          select: () => ({
            eq: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: unlocked && table === 'user_companion_unlocks' ? { id: 'u1' } : null,
                    error: null,
                  }),
                }),
              }),
            }),
          }),
          upsert: async () => ({ data: null, error: null }),
        }),
      })) as never;

    const signer = async ({ key }: { key: string }) => `https://r2.example.com/${key}?sig=ok`;

    // Unowned without preview -> 403
    const denied = await handleCompanionAssets(
      new Request('https://edge.local', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt' },
        body: JSON.stringify({ companionId: 'marlo', preview: false }),
      }),
      { makeClient: mockClient(false), signer },
    );
    assertEquals(denied.status, 403);

    // Unowned first preview -> 200 signed URLs
    const preview = await handleCompanionAssets(
      new Request('https://edge.local', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt' },
        body: JSON.stringify({ companionId: 'bean', preview: true }),
      }),
      { makeClient: mockClient(false), signer },
    );
    assertEquals(preview.status, 200);
    const previewBody = await preview.json();
    assertEquals(previewBody.owned, false);
    assertEquals(
      previewBody.files.water,
      'https://r2.example.com/companions/v1/bean_water.mp4?sig=ok',
    );

    // Owned -> 200 without preview flag
    const owned = await handleCompanionAssets(
      new Request('https://edge.local', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt' },
        body: JSON.stringify({ companionId: 'marlo' }),
      }),
      { makeClient: mockClient(true), signer },
    );
    assertEquals(owned.status, 200);
    const ownedBody = await owned.json();
    assertEquals(ownedBody.owned, true);
    assertEquals(
      ownedBody.files.steps,
      'https://r2.example.com/companions/v1/marlo_steps.mp4?sig=ok',
    );
  },
);
