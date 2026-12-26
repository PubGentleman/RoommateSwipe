/**
 * Formats the subtitle line under the Host Dashboard greeting.
 * Hides free-tier "Upgrade to unlock all features" copy during BETA_MODE.
 */
export function getHostPlanSummaryText(params: {
  plan?: string | null;
  isAgent: boolean;
  isCompany: boolean;
  activeCount: number;
  betaMode: boolean;
  isFreePlan: (plan?: string | null) => boolean;
  monthlyPriceLabel: (planKey: string, role: 'host' | 'agent' | 'company') => string;
}): string | null {
  const { plan, isAgent, isCompany, activeCount, betaMode, isFreePlan, monthlyPriceLabel } = params;
  const rawPlan = plan || '';

  if (isAgent) {
    const agentPlanBase = rawPlan.replace(/^agent_/, '');
    if (agentPlanBase === 'pay_per_use' || !agentPlanBase || agentPlanBase === 'free') {
      return betaMode ? null : 'Agent Free \u00B7 Upgrade for more features';
    }
    if (agentPlanBase === 'starter') return `Agent Solo \u00B7 ${monthlyPriceLabel('agent_starter', 'agent')}`;
    if (agentPlanBase === 'pro') return `Agent Pro \u00B7 ${monthlyPriceLabel('agent_pro', 'agent')}`;
    return `Agent Business \u00B7 ${monthlyPriceLabel('agent_business', 'agent')} \u00B7 ${activeCount} listings active`;
  }

  if (isCompany) {
    const cp = rawPlan.replace(/^company_/, '');
    if (cp === 'starter') return `Company Starter \u00B7 ${monthlyPriceLabel('company_starter', 'company')}`;
    if (cp === 'pro') return `Company Pro \u00B7 ${monthlyPriceLabel('company_pro', 'company')}`;
    if (cp === 'enterprise') return `Company Enterprise \u00B7 Custom \u00B7 ${activeCount} listings active`;
    return betaMode ? null : 'Company Free \u00B7 Upgrade to unlock all features';
  }

  const bp = rawPlan.replace(/^(agent_|company_)/, '');
  if (isFreePlan(plan)) {
    return betaMode ? null : 'Free Plan \u00B7 Upgrade to unlock all features';
  }
  if (bp === 'starter') return `Host Starter \u00B7 ${monthlyPriceLabel('starter', 'host')}`;
  if (bp === 'pro') return `Host Pro \u00B7 ${monthlyPriceLabel('pro', 'host')}`;
  return `Host Business \u00B7 ${monthlyPriceLabel('business', 'host')} \u00B7 ${activeCount} listings active`;
}
