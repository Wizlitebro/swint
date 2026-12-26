import {
  calculateFlutterwaveCustomerFeeKobo,
  calculateFlutterwaveFeeBreakdown,
  flutterwaveAmountMatchesKobo,
  parseFlutterwaveAmountKobo,
} from "./flutterwave-fees.ts";

function assertEqual(actual: number | null, expected: number | null) {
  if (actual !== expected) {
    throw new Error(`Expected ${expected}, received ${actual}.`);
  }
}

Deno.test("grosses up the student-paid 0.9% fee for a ₦3,500 Flutterwave payment", () => {
  const result = calculateFlutterwaveFeeBreakdown(350_000, 3_150, "payer");
  assertEqual(result.swintFeeDisplayedKobo, 3_150);
  assertEqual(result.vatGrossUpKobo, 531);
  assertEqual(result.splitCommissionKobo, 3_681);
  assertEqual(result.totalChargedKobo, 353_681);
});

Deno.test("adds the VAT gross-up to the collector-paid fee for a ₦3,500 payment", () => {
  const result = calculateFlutterwaveFeeBreakdown(350_000, 3_150, "payee");
  assertEqual(result.swintFeeDisplayedKobo, 3_150);
  assertEqual(result.vatGrossUpKobo, 525);
  assertEqual(result.splitCommissionKobo, 3_675);
  assertEqual(result.totalChargedKobo, 350_000);
  assertEqual(result.totalChargedKobo - result.splitCommissionKobo, 346_325);
});

Deno.test("rounds up the student-paid commission for a ₦1,500 payment", () => {
  const result = calculateFlutterwaveFeeBreakdown(150_000, 1_350, "payer");
  assertEqual(result.swintFeeDisplayedKobo, 1_350);
  assertEqual(result.vatGrossUpKobo, 228);
  assertEqual(result.splitCommissionKobo, 1_578);
  assertEqual(result.totalChargedKobo, 151_578);
});

Deno.test("rounds up the student-paid commission for an odd ₦2,750 price", () => {
  const result = calculateFlutterwaveFeeBreakdown(275_000, 2_475, "payer");
  assertEqual(result.swintFeeDisplayedKobo, 2_475);
  assertEqual(result.vatGrossUpKobo, 417);
  assertEqual(result.splitCommissionKobo, 2_892);
  assertEqual(result.totalChargedKobo, 277_892);
});

Deno.test("discloses the ₦2,500 student-paid Flutterwave total in exact kobo", () => {
  const result = calculateFlutterwaveFeeBreakdown(250_000, 2_250, "payer");
  const gatewayFeeKobo = calculateFlutterwaveCustomerFeeKobo(
    result.totalChargedKobo,
    true,
  );
  assertEqual(result.swintFeeDisplayedKobo, 2_250);
  assertEqual(result.vatGrossUpKobo, 379);
  assertEqual(result.splitCommissionKobo, 2_629);
  assertEqual(gatewayFeeKobo, 5_053);
  assertEqual(
    250_000 + result.swintFeeDisplayedKobo + result.vatGrossUpKobo +
      gatewayFeeKobo,
    257_682,
  );
});

Deno.test("does not add the Flutterwave customer fee when disclosure is disabled", () => {
  assertEqual(calculateFlutterwaveCustomerFeeKobo(252_629, false), 0);
});

Deno.test("parses only Flutterwave amounts expressible in whole kobo", () => {
  assertEqual(parseFlutterwaveAmountKobo("3536.81"), 353_681);
  assertEqual(parseFlutterwaveAmountKobo(3500), 350_000);
  assertEqual(parseFlutterwaveAmountKobo("3536.811"), null);
  if (
    !flutterwaveAmountMatchesKobo("3536.81", 353_681) ||
    flutterwaveAmountMatchesKobo("3500.00", 353_681) ||
    flutterwaveAmountMatchesKobo("3536.811", 353_681)
  ) {
    throw new Error(
      "Expected the verified amount to match the saved total exactly in kobo.",
    );
  }
});
