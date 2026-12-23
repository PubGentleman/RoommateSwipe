/**
 * Web stub for RevenueCat (react-native-purchases).
 * Web billing uses Stripe Checkout directly; importing react-native-purchases on web pulls
 * @revenuecat/purchases-js + https://js.stripe.com/basil/stripe.js into the main bundle even on
 * non-payment routes (/contact, /verification). Keeping this stub removes that unused bundle & script.
 */
import type { PurchasesOffering, PurchasesPackage, CustomerInfo } from 'react-native-purchases';

export const RC_ENTITLEMENTS = {
  PLUS: 'plus',
  ELITE: 'elite',
  HOST_STARTER: 'host_starter',
  HOST_PRO: 'host_pro',
  HOST_BUSINESS: 'host_business',
  HOST_AGENT_STARTER: 'host_agent_starter',
  HOST_AGENT_PRO: 'host_agent_pro',
  HOST_AGENT_BUSINESS: 'host_agent_business',
  HOST_COMPANY_STARTER: 'host_company_starter',
  HOST_COMPANY_PRO: 'host_company_pro',
  HOST_COMPANY_ENTERPRISE: 'host_company_enterprise',
} as const;

export const RC_OFFERING_KEYS = {
  RENTER: 'renter_plans',
  HOST: 'host_plans',
  AGENT: 'agent_plans',
  COMPANY: 'company_plans',
} as const;

export const isRevenueCatConfigured = (): boolean => false;
export async function initRevenueCat(_userId?: string): Promise<void> {}
export async function identifyUser(_userId: string): Promise<void> {}
export async function logoutRevenueCat(): Promise<void> {}
export async function getOfferings(): Promise<{
  renter?: PurchasesOffering;
  host?: PurchasesOffering;
  agent?: PurchasesOffering;
  company?: PurchasesOffering;
}> {
  return {};
}
export function findPackage(
  _offering: PurchasesOffering | undefined,
  _plan: string,
  _billingCycle: 'monthly' | '3month' | 'annual',
): PurchasesPackage | null {
  return null;
}
export async function purchasePackage(_pkg: PurchasesPackage): Promise<{ success: boolean; customerInfo?: CustomerInfo; error?: string }> {
  return { success: false, error: 'In-app purchases are only available on iOS and Android.' };
}
export async function restorePurchases(): Promise<{ success: boolean; customerInfo?: CustomerInfo; error?: string }> {
  return { success: false, error: 'Restore purchases is only available on iOS and Android.' };
}
export async function getCustomerInfo(): Promise<CustomerInfo | null> {
  return null;
}
export function getActiveEntitlements(_info: CustomerInfo): string[] {
  return [];
}
export function hasEntitlement(_info: CustomerInfo, _entitlement: string): boolean {
  return false;
}
export function getActivePlanFromEntitlements(_info: CustomerInfo): { plan: string; planType: 'renter' | 'host' } | null {
  return null;
}
export function mapProductToPlan(_productIdentifier: string): { plan: string; billingCycle: 'monthly' | '3month' | 'annual'; planType: 'renter' | 'host' } | null {
  return null;
}
