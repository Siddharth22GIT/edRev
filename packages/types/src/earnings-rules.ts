// Earnings integrity (docs/modules/earnings.md §A2): one list of currencies, exchange rates set by the institution
// (never by the student), and text limits. Used by the API (validation, conversion) and the web form.

export const EARNING_CURRENCIES = ["INR", "USD", "EUR", "GBP", "AUD", "CAD", "SGD", "AED"] as const;
export type EarningCurrency = (typeof EARNING_CURRENCIES)[number];

/** Rupees per one unit of each currency. An Administrator updates them on /settings (Settings.exchangeRates). */
export const DEFAULT_EXCHANGE_RATES: Record<EarningCurrency, number> = {
  INR: 1,
  USD: 83.2,
  EUR: 91.5,
  GBP: 108,
  AUD: 55.4,
  CAD: 61.3,
  SGD: 62.6,
  AED: 22.65,
};

export const CURRENCY_SYMBOLS: Record<EarningCurrency, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AUD: "A$", CAD: "C$", SGD: "S$", AED: "AED" };

export const EARNING_TEXT_LIMITS = { platformName: 60, projectTitle: 120, evidence: 300, reason: 300 } as const;
/** Highest believable rate (rupees per unit); stops typos like 8320 instead of 83.20. */
export const MAX_EXCHANGE_RATE = 1000;
/** Highest single amount in the original currency (typo guard, not a business limit). */
export const MAX_EARNING_AMOUNT = 10_000_000;

export function isEarningCurrency(value: unknown): value is EarningCurrency {
  return typeof value === "string" && (EARNING_CURRENCIES as readonly string[]).includes(value.toUpperCase());
}

/** The saved rates on top of the defaults (a currency missing from the saved list keeps its default). */
export function effectiveExchangeRates(saved?: Partial<Record<string, number>> | null): Record<EarningCurrency, number> {
  const out = { ...DEFAULT_EXCHANGE_RATES };
  for (const c of EARNING_CURRENCIES) {
    const v = saved?.[c];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) out[c] = v;
  }
  out.INR = 1;
  return out;
}

/** Checks an Administrator's rate table. Returns problems (empty = fine) and the cleaned table. */
export function exchangeRatesProblems(input: unknown): { problems: string[]; rates?: Record<EarningCurrency, number> } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { problems: ["exchangeRates must be an object like { USD: 83.2 }."] };
  const problems: string[] = [];
  const rates = { ...DEFAULT_EXCHANGE_RATES };
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const code = key.toUpperCase();
    if (!isEarningCurrency(code)) {
      problems.push(`${key} isn't one of the allowed currencies (${EARNING_CURRENCIES.join(", ")}).`);
      continue;
    }
    if (code === "INR") {
      if (value !== 1) problems.push("INR is always 1.");
      continue;
    }
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > MAX_EXCHANGE_RATE) {
      problems.push(`${code} must be a number above 0 and at most ${MAX_EXCHANGE_RATE}.`);
      continue;
    }
    rates[code as EarningCurrency] = Math.round(value * 10000) / 10000;
  }
  return problems.length ? { problems } : { problems, rates };
}

/** Rupee value with paise precision. */
export function convertToInr(amount: number, rate: number): number {
  return Number((amount * rate).toFixed(2));
}
