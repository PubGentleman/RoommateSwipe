/**
 * Weekly host analytics email (Starter and above). Pure formatter; the sender lives in the draft
 * edge function host-weekly-analytics and is off behind HOST_WEEKLY_EMAIL_ENABLED.
 */
import { rollup, pctChange, type HostAnalyticsPayload, fmtDay } from './hostAnalyticsTiers';

export function weeklyEmailEligible(p: HostAnalyticsPayload): boolean { return !!p.features?.weekly_email; }

export function formatWeeklyEmail(firstName: string, p: HostAnalyticsPayload): { subject: string; text: string } | null {
  if (!weeklyEmailEligible(p)) return null;
  const ls = p.listings || [];
  const t = rollup(ls);
  const lines = ls.map((l) => '- ' + l.title + ': ' + l.views + ' views, ' + l.saves + ' saves, ' + l.inquiries + ' inquiries');
  const trend = p.pro ? pctChange(p.pro.totals.views, p.pro.previous.views) : null;
  const text = [
    'Hi ' + (firstName || 'there') + ',',
    '',
    'Your listings from ' + fmtDay(p.from) + ' to ' + fmtDay(p.to) + ':',
    t.views + ' views, ' + t.saves + ' saves, ' + t.inquiries + ' inquiries.' + (trend == null ? '' : ' Views ' + (trend >= 0 ? 'up ' : 'down ') + Math.abs(trend) + '% from the week before.'),
    '',
    ...(lines.length ? lines : ['You have no listings yet.']),
    '',
    'Open Rhome and go to Dashboard, then Analytics, for details.',
  ].join('\n');
  return { subject: 'Your Rhome listings this week: ' + t.views + ' views, ' + t.inquiries + ' inquiries', text };
}
