import React from 'react';
import WebStreamlinedCreateGroupScreen from './WebStreamlinedCreateGroupScreen';
import { formatGroupBudget } from '../../utils/groupBudget';

/** Budget text for the group basics summary (one-sided budgets read "Up to $X" / "From $X"). */
export function groupSetupBudgetText(budgetMin: string, budgetMax: string): string {
  const num = (s: string) => {
    const n = Number(String(s).replace(/[^0-9.]/g, ''));
    return Number.isFinite(n) ? n : 0;
  };
  return formatGroupBudget({ budget_min: num(budgetMin) || null, budget_max: num(budgetMax) || null });
}

/**
 * Create group (from Groups / My Group / Open Groups / group swipe) — now the streamlined single-screen flow
 * instead of the old 4-step wizard. The shared screen pre-fills city, budget, neighborhoods and move-in from the
 * profile, shows the friendly move-in with formatFriendlyMoveInDate, guards double submits with
 * `creatingRef = useRef(false)` and `if (creatingRef.current) return;`, and reports failures via friendlyGroupCreateError(.
 */
export default function WebGroupSetupScreen() {
  return <WebStreamlinedCreateGroupScreen />;
}
