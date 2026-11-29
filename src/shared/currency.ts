/**
 * Shared currency configuration for the Job Tracker extension.
 *
 * Centralizes all currency codes, labels, and helpers so the currency
 * dropdown and salary formatting logic are consistent across popup,
 * options, and any other part of the app.
 */

export type Currency =
  | "USD"
  | "EUR"
  | "GBP"
  | "JPY"
  | "CAD"
  | "AUD"
  | "INR"
  | "SGD"
  | "NGN"
  | "KES"
  | "GHS"
  | "ZAR"
  | "EGP"
  | "MAD"
  | "XOF"
  | "XAF"
  | "other";

export const SUPPORTED_CURRENCIES: Currency[] = [
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "CAD",
  "AUD",
  "INR",
  "SGD",
  "NGN",
  "KES",
  "GHS",
  "ZAR",
  "EGP",
  "MAD",
  "XOF",
  "XAF",
  "other",
];

export const CURRENCY_LABELS: Record<Currency, string> = {
  USD: "USD",
  EUR: "EUR",
  GBP: "GBP",
  JPY: "JPY",
  CAD: "CAD",
  AUD: "AUD",
  INR: "INR",
  SGD: "SGD",
  NGN: "NGN",
  KES: "KES",
  GHS: "GHS",
  ZAR: "ZAR",
  EGP: "EGP",
  MAD: "MAD",
  XOF: "XOF",
  XAF: "XAF",
  other: "Other",
};

export const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
  CAD: "C$",
  AUD: "A$",
  INR: "₹",
  SGD: "S$",
  NGN: "₦",
  KES: "KSh",
  GHS: "₵",
  ZAR: "R",
  EGP: "E£",
  MAD: "DH",
  XOF: "CFA",
  XAF: "FCFA",
};

/** Returns true when the currency is the "Other" free-text option. */
export function isOtherCurrency(currency: Currency | string | undefined): boolean {
  return currency === "other" || currency === undefined || currency === null;
}

/**
 * Returns the display label for a currency code.
 * Falls back to the raw code if no label is defined.
 */
export function getCurrencyLabel(currency: Currency | string | undefined): string {
  if (!currency) return "";
  return CURRENCY_LABELS[currency as Currency] ?? currency;
}

/**
 * Returns the currency symbol for a code, or empty string if unknown.
 */
export function getCurrencySymbol(currency: Currency | string | undefined): string {
  if (!currency) return "";
  return CURRENCY_SYMBOLS[currency as Currency] ?? "";
}

/**
 * Formats salary for display: amount + optional currency code at the end.
 * Strips any existing currency symbols/codes from the amount first so there's
 * no duplication. When currency is "other" or undefined, only the amount is shown.
 */
export function formatSalary(
  salaryRange: string | undefined,
  currency: Currency | string | undefined
): string {
  if (!salaryRange) return "";

  // When currency is "other" or undefined, show the amount as-is
  if (isOtherCurrency(currency) || !currency) {
    return salaryRange;
  }

  // Strip any existing currency symbols/codes from the amount,
  // then append the currency code only at the end
  const cleanAmount = sanitizeSalaryRange(salaryRange);
  return cleanAmount ? `${cleanAmount} ${currency}` : salaryRange;
}

/**
 * Strips currency codes and symbols from a free-text salary input so the
 * currency can be appended separately from the dropdown. Only call this
 * when a specific currency (not "Other") is selected.
 */
const CURRENCY_CODES_REGEX = /\b(USD|EUR|GBP|JPY|CAD|AUD|INR|SGD|NGN|KES|GHS|ZAR|EGP|MAD|XOF|XAF)\b/gi;
const CURRENCY_SYMBOLS_REGEX = /[$€£¥₹₦¢]/g;

export function sanitizeSalaryRange(value: string): string {
  return value
    .replace(CURRENCY_CODES_REGEX, "")
    .replace(CURRENCY_SYMBOLS_REGEX, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Prepares salary range and currency for storage based on the selected
 * currency dropdown value.
 *
 * - When currency is "other": stores salary as-is, currency as undefined
 * - When currency is a specific code: sanitizes salary, stores currency code
 */
export function prepareSalaryForStorage({
  salary,
  currency,
}: {
  salary: string;
  currency: Currency | string | undefined;
}): { salaryRange: string | undefined; currency: string | undefined } {
  const trimmed = salary.trim();
  if (!trimmed) {
    return { salaryRange: undefined, currency: undefined };
  }

  if (isOtherCurrency(currency)) {
    return { salaryRange: trimmed, currency: "other" };
  }

  return {
    salaryRange: sanitizeSalaryRange(trimmed) || undefined,
    currency: currency || undefined,
  };
}
