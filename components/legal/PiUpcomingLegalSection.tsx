import React from 'react';
import { View, Text } from 'react-native';
import { LegalAnchor, LegalH2, LegalH3, LegalP, LegalBullet, LegalRichText, legalD3Styles } from './LegalD3';
import {
  PI_POLICY_EFFECTIVE_LABEL,
  PI_POLICY_UPCOMING_HEADING,
  PI_POLICY_PRIVACY_UPCOMING_NOTE,
  PI_POLICY_TERMS_UPCOMING_NOTE,
  PI_POLICY_PRIVACY_BLOCKS,
  PI_POLICY_TERMS_LABEL,
  PI_POLICY_TERMS_BODY,
} from '../../constants/piPolicyUpcoming';

/**
 * Upcoming Pi profiles policy text, shown after the current policy on the Privacy and Terms pages.
 * Legal text is verbatim from EDITED.md. Needs Designer pass.
 */
export function PiUpcomingPrivacySection({ id = 'pi-profiles-upcoming' }: { id?: string }) {
  return (
    <LegalAnchor id={id} style={legalD3Styles.section}>
      <View testID="pi-policy-privacy-upcoming">
        <LegalH3>{PI_POLICY_UPCOMING_HEADING + ' — ' + PI_POLICY_EFFECTIVE_LABEL}</LegalH3>
        <LegalP>{PI_POLICY_PRIVACY_UPCOMING_NOTE}</LegalP>
        {PI_POLICY_PRIVACY_BLOCKS.map((b, i) => {
          if (b.t === 'h') return <LegalH2 key={i}>{b.text}</LegalH2>;
          if (b.t === 'sub') return <LegalH3 key={i}>{b.text}</LegalH3>;
          if (b.t === 'ul') return (
            <View key={i}>
              {b.items.map((it, j) => <LegalBullet key={j}>{it}</LegalBullet>)}
            </View>
          );
          return <LegalRichText key={i} text={b.text} />;
        })}
      </View>
    </LegalAnchor>
  );
}

export function PiUpcomingTermsSection({ id = 'pi-terms-upcoming' }: { id?: string }) {
  return (
    <LegalAnchor id={id} style={legalD3Styles.section}>
      <View testID="pi-policy-terms-upcoming">
        <LegalH3>{PI_POLICY_UPCOMING_HEADING + ' — ' + PI_POLICY_EFFECTIVE_LABEL}</LegalH3>
        <LegalP>{PI_POLICY_TERMS_UPCOMING_NOTE}</LegalP>
        <LegalP>
          <Text style={{ fontWeight: '700' }}>{PI_POLICY_TERMS_LABEL}</Text>{' ' + PI_POLICY_TERMS_BODY}
        </LegalP>
      </View>
    </LegalAnchor>
  );
}
