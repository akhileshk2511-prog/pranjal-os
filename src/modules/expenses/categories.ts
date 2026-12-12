export const EXPENSE_CATEGORIES = ['photography', 'ads', 'legal', 'travel', 'printing', 'staging', 'other'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  photography: 'Photography and video',
  ads: 'Ads',
  legal: 'Legal and documentation',
  travel: 'Travel',
  printing: 'Printing',
  staging: 'Staging',
  other: 'Other',
};
