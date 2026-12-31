import React from 'react';
import { useNavigation } from '@react-navigation/native';
import {
  LegalD3Page, LegalAnchor, LegalH2, LegalRichText, LegalDocLinks, LegalDocLink, legalD3Styles,
  type LegalDoc,
} from '../../components/legal/LegalD3';

/**
 * Shared layout for the legal pages (/privacy, /terms, /fair-housing). Legal (Nov 30 2026); copy updated for Errol's review Dec 24 2026.
 * The loud orange draft/attorney-review banner was removed (Dec 24 2026). No attorney-review or approval claim is made.
 * LEGAL_REVIEW_NOTE is empty so no review line is shown; set it only if a status line is wanted again.
 * Dec 27 2026: rendered in the shared Legal Screens D3 template (Designer) on mobile web and desktop web.
 */
export const LEGAL_REVIEW_NOTE = '';
export const LEGAL_LAST_UPDATED = 'Last updated: December 31, 2026';

export const slugifyLegal = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function LegalDraftPage({ title, intro, sections, otherLabel, otherRoute, extraLinks = [], doc, afterSections }: {
  title: string;
  intro: string;
  sections: { title: string; body: string | string[] }[];
  otherLabel: string;
  otherRoute: string;
  extraLinks?: { label: string; route: string }[];
  doc?: LegalDoc;
  /** Optional content rendered after the last section (e.g. an upcoming policy update). */
  afterSections?: React.ReactNode;
}) {
  const navigation = useNavigation<any>();
  const go = (route: string) => { try { navigation.navigate(route as never); } catch { /* no-op */ } };
  const activeDoc: LegalDoc = doc ?? (title === 'Privacy Policy' ? 'privacy' : 'terms');
  const toc = sections.map((sec) => ({ id: slugifyLegal(sec.title), label: sec.title }));
  // An upcoming update sits just before the closing Contact section, matching the static HTML pages.
  const contactIdx = afterSections ? sections.findIndex((sec) => sec.title === 'Contact') : -1;
  const splitBeforeContact = contactIdx >= 0;
  const mainSections = splitBeforeContact ? sections.slice(0, contactIdx) : sections;
  const tailSections = splitBeforeContact ? sections.slice(contactIdx) : [];
  const renderSection = (sec: { title: string; body: string | string[] }, isLast: boolean) => (
    <LegalAnchor
      key={sec.title}
      id={slugifyLegal(sec.title)}
      style={[legalD3Styles.section, isLast ? legalD3Styles.sectionLast : null]}
    >
      <LegalH2>{sec.title}</LegalH2>
      {(Array.isArray(sec.body) ? sec.body : [sec.body]).map((b, i) => (
        <LegalRichText key={i} text={b} />
      ))}
    </LegalAnchor>
  );
  return (
    <LegalD3Page doc={activeDoc} title={title} date={intro} toc={toc}>
      {LEGAL_REVIEW_NOTE ? <LegalRichText text={LEGAL_REVIEW_NOTE} /> : null}
      {mainSections.map((sec) => renderSection(sec, !splitBeforeContact && sec === sections[sections.length - 1]))}
      {afterSections ?? null}
      {tailSections.map((sec) => renderSection(sec, sec === sections[sections.length - 1]))}
      <LegalDocLinks>
        <LegalDocLink label={otherLabel} onPress={() => go(otherRoute)} />
        {extraLinks.map((l) => (
          <LegalDocLink key={l.route} label={l.label} onPress={() => go(l.route)} />
        ))}
      </LegalDocLinks>
    </LegalD3Page>
  );
}
