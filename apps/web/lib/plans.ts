/**
 * The two plans' prices, in one place. Set them when the owner decides, e.g. monthly: "£29".
 *
 * While a value is null the page says "Price coming soon" (or leaves the allowance out) instead of showing
 * "[PRICE]" or "[X]" to visitors.
 */
export const PLANS = {
  ownModel: { monthly: null as string | null },
  aiIncluded: { monthly: null as string | null, jobsPerMonth: null as number | null },
};

export const PRICE_PENDING = "Price coming soon";
