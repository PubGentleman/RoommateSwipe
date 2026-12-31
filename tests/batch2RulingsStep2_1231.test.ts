import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { stripProtectedFields } from '../supabase/functions/_shared/matching/fairHousing';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('Batch 2 rulings: step 2 gender guardrails', () => {
  it('strips gender and self-described gender before any AI prompt', () => {
    const safe = stripProtectedFields({
      bio: 'hello',
      gender: 'self_describe',
      gender_self_description: 'genderfluid',
      genderSelfDescription: 'genderfluid',
      nested: { gender: 'woman', keep: 1 },
    }) as any;
    expect(safe).toEqual({ bio: 'hello', nested: { keep: 1 } });
  });

  it('step 2 shows the Designer gender chips and helper text', () => {
    const view = read('screens/web/firstProfile/FirstProfileWizardView.tsx');
    for (const label of ['Woman', 'Man', 'Non-binary', 'Self-describe', 'Prefer not to say']) expect(view).toContain("label: '" + label + "'");
    expect(view).toContain("Live-in hosts can see this. Other hosts can't.");
    expect(view).toContain("color: '#4B5563'");
  });

  it('only live-in hosts can be shown a renter gender: host detail strips gender and the host component asks the gated server RPC', () => {
    const detail = read('screens/web/WebRenterProfileDetailScreen.tsx');
    expect(detail).toContain("'gender', 'gender_self_description']) delete u[k]");
    const hostGender = read('components/HostRenterGender.tsx');
    expect(hostGender).toContain("rpc('get_visible_user_genders'");
    const mig = fs.readdirSync(path.join(__dirname, '..', 'supabase', 'migrations')).filter((f) => f.endsWith('.sql'))
      .map((f) => read('supabase/migrations/' + f)).join('\n');
    expect(mig).toMatch(/host_can_see_gender/);
    expect(mig).toMatch(/room_in_host_home/);
  });

  it('photo remove control is a 32px white circle with a 44px hit area', () => {
    const layout = read('components/onboarding/Batch2Layout.tsx');
    expect(layout).toContain('removeHit: { position: \'absolute\', top: 0, right: 0, width: 44, height: 44');
    expect(layout).toContain('remove: { width: 32, height: 32, borderRadius: 16, backgroundColor: \'#FFFFFF\'');
    expect(layout).toContain('From Google');
  });
});
