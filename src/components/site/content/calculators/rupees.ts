import { formatINR, formatINRCompact } from '@/lib/format';
/** Calculators work in rupees; the shared formatters take paise. */
export const rs = (rupees: number): string => formatINR(Math.round(rupees) * 100);
export const rsCompact = (rupees: number): string => formatINRCompact(Math.round(rupees) * 100);
