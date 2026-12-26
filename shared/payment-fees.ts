type ProviderFeeEstimate = {
  percent_bps?: unknown;
  fixed_kobo?: unknown;
  cap_kobo?: unknown;
};

export function estimateProviderFeeKobo(amountKobo: number, config: unknown): number | null {
  if (!Number.isSafeInteger(amountKobo) || amountKobo < 0 || !config || typeof config !== 'object') {
    return null;
  }

  const estimate = config as ProviderFeeEstimate;
  const percentBps = Number(estimate.percent_bps);
  const fixedKobo = Number(estimate.fixed_kobo);
  const capKobo = Number(estimate.cap_kobo ?? 0);
  if (!Number.isInteger(percentBps) || percentBps < 0 || percentBps > 1000
    || !Number.isSafeInteger(fixedKobo) || fixedKobo < 0 || fixedKobo > 500000
    || !Number.isSafeInteger(capKobo) || capKobo < 0 || capKobo > 500000
    || (percentBps === 0 && fixedKobo === 0)) {
    return null;
  }

  const rate = percentBps / 10000;
  const calculated = Math.ceil((amountKobo * rate + fixedKobo) / (1 - rate));
  if (!Number.isSafeInteger(calculated)) return null;
  return capKobo > 0 ? Math.min(calculated, capKobo) : calculated;
}

export function hasProviderFeeEstimate(config: unknown): boolean {
  return estimateProviderFeeKobo(10000, config) !== null;
}

export function getPaystackTransactionChargeKobo(swintFeeDisplayedKobo: number | null | undefined): number | null {
  if (typeof swintFeeDisplayedKobo !== 'number'
    || !Number.isSafeInteger(swintFeeDisplayedKobo)
    || swintFeeDisplayedKobo <= 0) {
    return null;
  }
  return swintFeeDisplayedKobo;
}
