export type SwintFeeBearer = "payer" | "payee";

export type FlutterwaveFeeBreakdown = {
  swintFeeDisplayedKobo: number;
  vatGrossUpKobo: number;
  splitCommissionKobo: number;
  totalChargedKobo: number;
};

function ceilDivide(numerator: number, denominator: number) {
  const quotient = Math.floor(numerator / denominator);
  return numerator % denominator === 0 ? quotient : quotient + 1;
}

export function calculateFlutterwaveCustomerFeeKobo(
  initializedTotalKobo: number,
  customerBearsFee: boolean,
): number {
  if (!Number.isSafeInteger(initializedTotalKobo) || initializedTotalKobo < 0) {
    throw new RangeError("Flutterwave initialized total must be a non-negative safe kobo integer.");
  }
  if (typeof customerBearsFee !== "boolean") {
    throw new TypeError("Flutterwave customer fee setting must be a boolean.");
  }
  if (!customerBearsFee) return 0;

  const feeKobo = Number((BigInt(initializedTotalKobo) * 2n + 99n) / 100n);
  if (!Number.isSafeInteger(feeKobo)) {
    throw new RangeError("Flutterwave customer fee exceeds the safe kobo range.");
  }
  return feeKobo;
}

export function calculateFlutterwaveFeeBreakdown(
  itemPriceKobo: number,
  swintFeeDisplayedKobo: number,
  whoPaysSwintFee: SwintFeeBearer,
): FlutterwaveFeeBreakdown {
  if (
    !Number.isSafeInteger(itemPriceKobo) || itemPriceKobo < 0 ||
    !Number.isSafeInteger(swintFeeDisplayedKobo) || swintFeeDisplayedKobo < 0 ||
    !["payer", "payee"].includes(whoPaysSwintFee)
  ) {
    throw new RangeError(
      "Flutterwave fee inputs must be non-negative safe kobo integers and a valid fee bearer.",
    );
  }

  const vatNumerator = itemPriceKobo * 15;
  if (!Number.isSafeInteger(vatNumerator)) {
    throw new RangeError("Flutterwave fee amount exceeds the safe kobo range.");
  }

  if (whoPaysSwintFee === "payee") {
    const vatGrossUpKobo = ceilDivide(vatNumerator, 10_000);
    const splitCommissionKobo = swintFeeDisplayedKobo + vatGrossUpKobo;
    if (!Number.isSafeInteger(splitCommissionKobo)) {
      throw new RangeError(
        "Flutterwave split commission exceeds the safe kobo range.",
      );
    }
    return {
      swintFeeDisplayedKobo,
      vatGrossUpKobo,
      splitCommissionKobo,
      totalChargedKobo: itemPriceKobo,
    };
  }

  const feeNumerator = swintFeeDisplayedKobo * 10_000;
  const grossUpNumerator = feeNumerator + vatNumerator;
  if (
    !Number.isSafeInteger(feeNumerator) ||
    !Number.isSafeInteger(grossUpNumerator)
  ) {
    throw new RangeError(
      "Flutterwave split commission exceeds the safe kobo range.",
    );
  }
  const splitCommissionKobo = ceilDivide(grossUpNumerator, 9_985);
  const vatGrossUpKobo = splitCommissionKobo - swintFeeDisplayedKobo;
  const totalChargedKobo = itemPriceKobo + splitCommissionKobo;
  if (!Number.isSafeInteger(totalChargedKobo)) {
    throw new RangeError("Flutterwave total exceeds the safe kobo range.");
  }

  return {
    swintFeeDisplayedKobo,
    vatGrossUpKobo,
    splitCommissionKobo,
    totalChargedKobo,
  };
}

export function parseFlutterwaveAmountKobo(amount: unknown): number | null {
  if (typeof amount !== "number" && typeof amount !== "string") return null;
  if (typeof amount === "number" && !Number.isFinite(amount)) return null;

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(amount).trim());
  if (!match) return null;

  const wholeNaira = Number(match[1]);
  const kobo = Number((match[2] ?? "").padEnd(2, "0") || 0);
  const amountKobo = wholeNaira * 100 + kobo;
  return Number.isSafeInteger(amountKobo) ? amountKobo : null;
}

export function flutterwaveAmountMatchesKobo(
  amount: unknown,
  expectedKobo: number,
): boolean {
  return Number.isSafeInteger(expectedKobo) &&
    expectedKobo >= 0 &&
    parseFlutterwaveAmountKobo(amount) === expectedKobo;
}
