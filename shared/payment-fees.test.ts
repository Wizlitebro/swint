import { estimateProviderFeeKobo, getPaystackTransactionChargeKobo } from './payment-fees.ts';

function assertEqual(actual: number | null, expected: number | null) {
  if (actual !== expected) {
    throw new Error(`Expected ${expected}, received ${actual}.`);
  }
}

Deno.test('estimates percentage and fixed provider fees with gross-up', () => {
  assertEqual(
    estimateProviderFeeKobo(1_000_000, { percent_bps: 150, fixed_kobo: 10_000 }),
    25_381,
  );
});

Deno.test('caps the provider fee estimate when configured', () => {
  assertEqual(
    estimateProviderFeeKobo(1_000_000, { percent_bps: 150, fixed_kobo: 10_000, cap_kobo: 20_000 }),
    20_000,
  );
});

Deno.test('rejects missing and invalid fee estimates', () => {
  assertEqual(estimateProviderFeeKobo(1_000_000, null), null);
  assertEqual(estimateProviderFeeKobo(1_000_000, { percent_bps: 10_000, fixed_kobo: 0 }), null);
  assertEqual(estimateProviderFeeKobo(1_000_000, { percent_bps: 0, fixed_kobo: 0 }), null);
});

Deno.test('uses only the displayed Swint fee as Paystack transaction charge', () => {
  assertEqual(getPaystackTransactionChargeKobo(3_150), 3_150);
});

Deno.test('rejects missing, zero, or invalid Paystack transaction charges', () => {
  assertEqual(getPaystackTransactionChargeKobo(undefined), null);
  assertEqual(getPaystackTransactionChargeKobo(0), null);
  assertEqual(getPaystackTransactionChargeKobo(1.5), null);
});
