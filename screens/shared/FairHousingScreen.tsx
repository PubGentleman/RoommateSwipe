import React from 'react';
import { Platform } from 'react-native';
import WebFairHousingScreen from '../web/WebFairHousingScreen';
import {
  LegalD3Page, LegalAnchor, LegalRichText, LegalContactCard, legalD3Styles,
} from '../../components/legal/LegalD3';
import {
  FAIR_HOUSING_DISCLAIMER_TITLE,
  FAIR_HOUSING_DISCLAIMER_PARAGRAPHS,
} from '../../constants/fairHousingDisclaimer';

/** Native Fair Housing Disclaimer (iOS / Android), Legal Screens D3 template (Dec 27 2026). Copy unchanged. */
export default function FairHousingScreen() {
  if (Platform.OS === 'web') return <WebFairHousingScreen />;
  return (
    <LegalD3Page
      doc="fairHousing"
      title={FAIR_HOUSING_DISCLAIMER_TITLE}
      date="Last Updated: December 24, 2026"
      toc={[{ id: 'fair-housing-disclaimer', label: FAIR_HOUSING_DISCLAIMER_TITLE }]}
    >
      <LegalAnchor id="fair-housing-disclaimer" style={[legalD3Styles.section, legalD3Styles.sectionLast]}>
        {FAIR_HOUSING_DISCLAIMER_PARAGRAPHS.map((paragraph, index) => (
          <LegalRichText key={index} text={paragraph} />
        ))}

        <LegalContactCard label="Report suspected fair housing violations" email="support@rhomeapp.io" />
      </LegalAnchor>
    </LegalD3Page>
  );
}
