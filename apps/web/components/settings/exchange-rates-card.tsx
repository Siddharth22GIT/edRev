"use client";

import { useEffect, useState } from "react";
import { CURRENCY_SYMBOLS, DEFAULT_EXCHANGE_RATES, EARNING_CURRENCIES, MAX_EXCHANGE_RATE, effectiveExchangeRates, type EarningCurrency, type SettingsSummary } from "@edurev/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconEarnings } from "@/components/ui/icons";
import { SkeletonRows } from "@/components/ui/skeleton";
import { useAction } from "@/lib/use-action";
import { useResource } from "@/lib/use-resource";

// A2 (docs/modules/earnings.md): the rupee value of every earning uses these rates, never one typed by a student.
// Changing a rate affects new earnings only; a verifier can still correct the rate of a single earning.

export function ExchangeRatesCard() {
  const settings = useResource<SettingsSummary>("/settings");
  const { run, busy } = useAction();
  const [rates, setRates] = useState<Record<EarningCurrency, string> | null>(null);

  useEffect(() => {
    if (!settings.data) return;
    const current = effectiveExchangeRates(settings.data.exchangeRates);
    setRates(Object.fromEntries(EARNING_CURRENCIES.map((c) => [c, String(current[c])])) as Record<EarningCurrency, string>);
  }, [settings.data]);

  if (settings.loading || !rates) {
    return (
      <Card id="exchange-rates">
        <SkeletonRows rows={2} />
      </Card>
    );
  }

  const parsed = Object.fromEntries(EARNING_CURRENCIES.map((c) => [c, Number(rates[c])])) as Record<EarningCurrency, number>;
  const invalid = EARNING_CURRENCIES.filter((c) => c !== "INR" && !(parsed[c] > 0 && parsed[c] <= MAX_EXCHANGE_RATE));

  return (
    <Card className="space-y-5 p-6" id="exchange-rates">
      <div>
        <h2 className="flex items-center gap-2 font-bold text-brand-text">
          <IconEarnings size={16} /> Exchange rates for earnings
        </h2>
        <p className="mt-1 text-xs text-brand-text-muted">
          Rupees per one unit. Students see the rupee value before they send an earning; they can't change the rate. New rates apply to new earnings.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {EARNING_CURRENCIES.filter((c) => c !== "INR").map((c) => (
          <label className="text-xs text-brand-text-muted" key={c}>
            1 {c} ({CURRENCY_SYMBOLS[c]}) =
            <span className="mt-1 flex items-center rounded-lg border border-brand-border bg-white focus-within:border-brand-blue">
              <span className="pl-3 text-sm text-brand-text-muted">₹</span>
              <input
                className={`num w-full rounded-lg bg-transparent px-2 py-2 text-sm text-brand-text outline-none ${invalid.includes(c) ? "text-rose-700" : ""}`}
                inputMode="decimal"
                onChange={(e) => setRates({ ...rates, [c]: e.target.value })}
                value={rates[c]}
              />
            </span>
          </label>
        ))}
      </div>
      {invalid.length > 0 && <p className="text-xs font-semibold text-rose-600">Each rate must be a number above 0 and at most {MAX_EXCHANGE_RATE}: check {invalid.join(", ")}.</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy === "rates" || invalid.length > 0}
          onClick={() => run("rates", "/settings", { method: "PUT", body: { exchangeRates: parsed }, success: "Exchange rates saved." })}
        >
          Save rates
        </Button>
        <Button onClick={() => setRates(Object.fromEntries(EARNING_CURRENCIES.map((c) => [c, String(DEFAULT_EXCHANGE_RATES[c])])) as Record<EarningCurrency, string>)} variant="secondary">
          Reset to the defaults
        </Button>
      </div>
    </Card>
  );
}
