import { describe, expect, it } from 'vitest';
import { isSocialQueryValid, normalizeSocialQuery, validateSocialProfile } from './socialProfile';

describe('public profile validation', () => {
  it('normalizes username search and treats separators literally', () => {
    expect(normalizeSocialQuery(' @Ari_fit ')).toBe('ari_fit');
    expect(isSocialQueryValid('@ari_fit')).toBe(true);
    expect(isSocialQueryValid('ab')).toBe(false);
    expect(isSocialQueryValid('ari%')).toBe(false);
  });
  it('rejects executable URLs, credentials, oversized bios and invalid handles', () => {
    const draft = {
      bio: 'Hello',
      training_style: 'Strength',
      instagram_handle: '@ari.fit',
      website_url: 'https://example.com/ari',
      is_public: true,
    };
    expect(validateSocialProfile(draft).valid).toBe(true);
    for (const url of [
      'javascript:alert(1)',
      'http://example.com',
      'https://user:pass@example.com',
      'file:///tmp/a',
    ])
      expect(validateSocialProfile({ ...draft, website_url: url }).valid).toBe(false);
    expect(validateSocialProfile({ ...draft, bio: 'a'.repeat(241) }).field).toBe('bio');
    expect(validateSocialProfile({ ...draft, instagram_handle: 'ari/redirect' }).field).toBe(
      'instagram_handle',
    );
  });
});
