export interface SocialProfileDraft {
  bio: string;
  training_style: string;
  instagram_handle: string;
  website_url: string;
  is_public: boolean;
}
export interface SocialProfile extends SocialProfileDraft {
  edited_at?: string | null;
  id: string;
  username: string;
  nickname: string;
  avatar_url: string | null;
}

export function normalizeSocialQuery(value: string): string {
  return value.trim().replace(/^@/, '').toLowerCase();
}
export function isSocialQueryValid(value: string): boolean {
  return /^[a-z0-9_.]{3,20}$/.test(normalizeSocialQuery(value));
}
export function validateSocialProfile(input: SocialProfileDraft): {
  valid: boolean;
  field?: keyof SocialProfileDraft;
} {
  if (input.bio.trim().length > 240) return { valid: false, field: 'bio' };
  if (input.training_style.trim().length > 80) return { valid: false, field: 'training_style' };
  const handle = input.instagram_handle.trim().replace(/^@/, '');
  if (handle && !/^[A-Za-z0-9_.]{1,30}$/.test(handle))
    return { valid: false, field: 'instagram_handle' };
  if (input.website_url.trim()) {
    try {
      const url = new URL(input.website_url.trim());
      if (
        input.website_url.trim().length > 2048 ||
        url.protocol !== 'https:' ||
        !/^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(url.hostname) ||
        url.href.length > 2048 ||
        url.username ||
        url.password
      )
        return { valid: false, field: 'website_url' };
    } catch {
      return { valid: false, field: 'website_url' };
    }
  }
  return { valid: true };
}
