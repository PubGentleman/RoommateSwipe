import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { pickAvatar, avatarForPhotos, isRemotePhoto } from '../utils/avatar';
import { isValidEmail, isAppleManaged, emailRowSubtitle, changeEmailError, cooldownLeft, EMAIL_COPY, RESEND_COOLDOWN_SECONDS } from '../utils/emailSettings';

const read = (p: string) => readFileSync(p, 'utf8');
const FILE = 'file:///var/mobile/Containers/Data/Application/X/Library/Caches/ImagePicker/a.jpg';

describe('profile picture sync and fallback', () => {
  it('shows avatar_url, else the first loadable photo, never a phone-local path', () => {
    expect(pickAvatar('https://a/x.jpg', ['https://b/y.jpg'])).toBe('https://a/x.jpg');
    expect(pickAvatar(null, ['https://b/y.jpg'])).toBe('https://b/y.jpg');
    expect(pickAvatar(FILE, [FILE])).toBeNull(); // Demo Renter on live: both are file:// paths
    expect(pickAvatar(FILE, [FILE, 'https://b/z.jpg'])).toBe('https://b/z.jpg');
    expect(pickAvatar(undefined, undefined)).toBeNull();
    expect(isRemotePhoto('ph://asset')).toBe(false);
  });
  it('avatar_url follows photos[0] only when it is a URL', () => {
    expect(avatarForPhotos(['https://b/y.jpg', 'https://c'])).toBe('https://b/y.jpg');
    expect(avatarForPhotos([FILE])).toBeUndefined();
    expect(avatarForPhotos([])).toBeUndefined();
  });
  it('every save path keeps users.avatar_url in sync', () => {
    const ps = read('services/profileService.ts');
    expect(ps).toMatch(/avatarForPhotos\(updates\.photos\)[\s\S]{0,200}from\('users'\)\.update\(\{ avatar_url: syncedAvatar \}\)/);
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).toContain('profilePicture: pickAvatar(supabaseUser.avatar_url, profile?.photos) || undefined');
    expect(auth).toContain('else if (updates.photos !== undefined && avatarForPhotos(updates.photos)) supabaseFields.avatar_url');
    expect(read('screens/web/WebFirstProfileWizardScreen.tsx')).not.toContain('if (!avatarUrl && d.photos[0])');
    // web questionnaire, web wizard and phone questionnaire all save photos through updateProfile
    for (const f of ['screens/web/WebProfileQuestionnaireScreen.tsx', 'screens/web/WebFirstProfileWizardScreen.tsx']) expect(read(f)).toMatch(/updateProfile\(user\.id, (profileUpdates|\{ photos: d\.photos \})\)/);
    expect(read('screens/shared/ProfileQuestionnaireScreen.tsx')).toContain('profilePicture: photos[0] || user?.profilePicture');
    expect(read('services/signupPhotoService.ts')).toContain("update({ avatar_url: photoUrl })");
  });
  it('host profile tab, host public profile (phone and web) and chat lists use the fallback', () => {
    const prof = read('screens/shared/ProfileScreen.tsx');
    expect(prof).toContain('const headerPhoto = pickAvatar(');
    expect(prof).not.toContain('<RNImage source={{ uri: user?.photos?.[0] || user?.profilePicture }}');
    expect(read('screens/renter/HostPublicProfileScreen.tsx')).toContain('profile?.photos)');
    expect(read('screens/web/WebHostPublicProfileScreen.tsx')).toContain('pickAvatar(user?.avatar_url, profile?.photos)');
    expect((read('services/messageService.ts').match(/fillAvatarFallbacks\(/g) || []).length).toBe(2);
  });
  it('draft 184 backfills only null avatars and records ids for rollback', () => {
    const sql = read('supabase/drafts/fixes/applied/184_avatar_url_sync.sql');
    expect(sql).toContain("where u.avatar_url is null and p.photos[1] ~* '^https?://'");
    expect(sql).toContain('private.avatar_backfill_184');
    const rb = read('supabase/drafts/fixes/applied/184_avatar_url_sync.rollback.sql');
    expect(rb).toContain('u.avatar_url = b.new_avatar_url');
    expect(rb).toContain('drop trigger if exists sync_avatar_from_photos');
  });
});

describe('account email area', () => {
  it('validates and compares addresses', () => {
    expect(isValidEmail(' Hello@Example.com ')).toBe(true);
    expect(isValidEmail('nope@x')).toBe(false);
    expect(changeEmailError('bad', 'a@b.co')).toBe(EMAIL_COPY.invalid);
    expect(changeEmailError('A@B.co', 'a@b.co')).toBe(EMAIL_COPY.same);
    expect(changeEmailError('new@b.co', 'a@b.co')).toBeNull();
  });
  it('subtitle shows the account email and status', () => {
    expect(emailRowSubtitle('a@b.co', true)).toBe('a@b.co · Confirmed');
    expect(emailRowSubtitle('a@b.co', false)).toBe('a@b.co · Not confirmed');
    expect(emailRowSubtitle(null, false)).toBe('No email on this account');
  });
  it('apple accounts are managed by Apple', () => {
    expect(isAppleManaged({ app_metadata: { provider: 'apple' } })).toBe(true);
    expect(isAppleManaged({ app_metadata: { provider: 'email', providers: ['email', 'apple'] } })).toBe(true);
    expect(isAppleManaged({ app_metadata: { provider: 'email' } })).toBe(false);
  });
  it('resend cooldown', () => {
    expect(RESEND_COOLDOWN_SECONDS).toBe(60);
    expect(cooldownLeft(null, 1000)).toBe(0);
    expect(cooldownLeft(0 + 1, 1 + 10_000)).toBe(50);
    expect(cooldownLeft(1, 1 + 61_000)).toBe(0);
    expect(EMAIL_COPY.resent('a@b.co')).toBe('Verification email sent to a@b.co');
    expect(EMAIL_COPY.changeSent).toBe('Check your inbox to confirm the new address. Your email changes after you confirm.');
  });
  it('phone and web open the same sheet; no window.prompt, no silent resend', () => {
    const sheet = read('components/EmailSettingsSheet.tsx');
    for (const k of ["supabase.auth.resend({ type: 'signup', email })", 'supabase.auth.updateUser({ email: normalizeEmail(next) })', 'EMAIL_COPY.apple', 'cooldownLeft(']) expect(sheet).toContain(k);
    expect(sheet).not.toContain('window.prompt');
    const prof = read('screens/shared/ProfileScreen.tsx');
    expect(prof).toContain('onPress={() => setEmailSheetOpen(true)}');
    expect(prof).toContain('subtitle={emailRowSubtitle(user?.email, !!user?.emailVerified)}');
    expect(prof).not.toMatch(/await supabase\.auth\.resend\(\{ type: 'signup', email: user\?\.email/);
    const web = read('screens/web/WebSettingsScreen.tsx');
    expect(web).not.toContain('window.prompt');
    expect(web).toContain('<EmailSettingsSheet');
  });
});
