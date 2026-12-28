import React from 'react';
import { View } from 'react-native';
import {
  LegalD3Page, LegalAnchor, LegalRichText, LegalContactCard, legalD3Styles,
} from '../../components/legal/LegalD3';
import {
  FAIR_HOUSING_DISCLAIMER_TITLE,
  FAIR_HOUSING_DISCLAIMER_PARAGRAPHS,
} from '../../constants/fairHousingDisclaimer';

/**
 * /fair-housing on web (Dec 27 2026, Errol): standalone Fair Housing Disclaimer in the shared Legal Screens D3
 * template, reachable from the 3-pill legal suite switcher. Copy is the exact verbatim Fair Housing Disclaimer
 * wording shared with the native FairHousingScreen (constants/fairHousingDisclaimer.ts).
 */
export const FAIR_HOUSING_LAST_UPDATED = 'Last Updated: December 24, 2026';

export default function WebFairHousingScreen() {
  return (
    <LegalD3Page
      doc="fairHousing"
      title={FAIR_HOUSING_DISCLAIMER_TITLE}
      date={FAIR_HOUSING_LAST_UPDATED}
      toc={[{ id: 'fair-housing-disclaimer', label: FAIR_HOUSING_DISCLAIMER_TITLE }]}
    >
      <LegalAnchor id="fair-housing-disclaimer" style={[legalD3Styles.section, legalD3Styles.sectionLast]}>
        <View>
          {FAIR_HOUSING_DISCLAIMER_PARAGRAPHS.map((paragraph, index) => (
            <LegalRichText key={index} text={paragraph} />
          ))}
        </View>
        <LegalContactCard label="Report suspected fair housing violations" email="support@rhomeapp.io" />
      </LegalAnchor>
    </LegalD3Page>
  );
}
