import React from 'react';
import { View, Text, Image, Pressable } from 'react-native';

/**
 * Walk Score(R) and Transit Score(R) with Walk Score's required attribution (walkscore.com/professional/branding-requirements):
 * the logo returned by the API, followed by the scores. The logo links to "How Walk Score Works" (help_link); each score links to the
 * address-specific page on walkscore.com (ws_link). Renders nothing when the listing has no saved scores.
 */
export const WALKSCORE_LOGO_URL = 'https://cdn.walk.sc/images/api-logo.png';
export const WALKSCORE_HELP_LINK = 'https://www.walkscore.com/how-it-works/';

export type WalkScoreMetaLike = {
  wsLink?: string | null;
  logoUrl?: string | null;
  helpLink?: string | null;
} | null | undefined;

const safeHttps = (u: unknown): string | null => {
  if (typeof u !== 'string') return null;
  try {
    const p = new URL(u);
    if (p.protocol !== 'https:') return null;
    const h = p.hostname.toLowerCase();
    // Only Walk Score's own hosts.
    // The live API returns https://www.redfin.com/how-walk-score-works as help_link (Walk Score is a Redfin company).
    if (h === 'www.walkscore.com' || h === 'walkscore.com' || h.endsWith('.walk.sc') || h === 'www.redfin.com' || h === 'redfin.com') return u;
    return null;
  } catch { return null; }
};

const linkProps = (href: string) => ({ href, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as any);

export default function WebWalkScoreRow({
  walkScore, walkScoreLabel, transitScore, transitScoreLabel, meta, size = 'card', ink = '#4A4A5A', muted = '#8A8A95', readable = false,
}: {
  walkScore?: number | null;
  walkScoreLabel?: string | null;
  transitScore?: number | null;
  transitScoreLabel?: string | null;
  meta?: WalkScoreMetaLike;
  size?: 'card' | 'detail';
  ink?: string; muted?: string;
  /** A1 card typography: 14px floor for the score text. */
  readable?: boolean;
}) {
  const hasWalk = typeof walkScore === 'number' && Number.isFinite(walkScore);
  const hasTransit = typeof transitScore === 'number' && Number.isFinite(transitScore);
  if (!hasWalk && !hasTransit) return null;

  const logo = safeHttps(meta?.logoUrl) || WALKSCORE_LOGO_URL;
  const help = safeHttps(meta?.helpLink) || WALKSCORE_HELP_LINK;
  const page = safeHttps(meta?.wsLink) || 'https://www.walkscore.com/';
  const detail = size === 'detail';
  const logoH = detail ? 19 : 14;
  const logoW = Math.round(logoH * (120 / 19));
  const num = detail ? 28 : readable ? 14 : 13;
  const lbl = readable ? 14 : 12;

  const score = (label: string, value: number, desc?: string | null) => (
    <Pressable
      accessibilityRole="link"
      {...linkProps(page)}
      onPress={(e: any) => { try { e?.stopPropagation?.(); } catch { /* no-op */ } }}
      style={{ flexDirection: detail ? 'column' : 'row', alignItems: detail ? 'flex-start' : 'baseline', gap: detail ? 2 : 4 }}
      accessibilityLabel={`${label} ${value}${desc ? `, ${desc}` : ''}. Opens this address on Walk Score`}
    >
      {detail ? <Text style={{ fontSize: 12, color: muted, fontWeight: '600' }}>{label}{'\u00AE'}</Text> : null}
      <Text style={{ fontSize: num, fontWeight: '800', color: ink }}>
        {!detail ? <Text style={{ fontSize: lbl, fontWeight: '600', color: muted }}>{label} </Text> : null}
        {value}
      </Text>
      {detail && desc ? <Text style={{ fontSize: 13, color: ink }}>{desc}</Text> : null}
    </Pressable>
  );

  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: detail ? 20 : 10, marginTop: detail ? 0 : 6 }}
      accessibilityLabel="Walk Score and Transit Score"
    >
      <Pressable
        accessibilityRole="link"
        {...linkProps(help)}
        onPress={(e: any) => { try { e?.stopPropagation?.(); } catch { /* no-op */ } }}
        accessibilityLabel="Walk Score logo. How Walk Score Works"
        style={{ paddingVertical: 2 }}
      >
        <Image source={{ uri: logo }} style={{ width: logoW, height: logoH }} resizeMode="contain" accessibilityLabel="Walk Score" />
      </Pressable>
      {hasWalk ? score('Walk Score', walkScore as number, walkScoreLabel) : null}
      {hasTransit ? score('Transit Score', transitScore as number, transitScoreLabel) : null}
    </View>
  );
}
