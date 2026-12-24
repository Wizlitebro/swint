import { createOrReuseSubaccount } from './flutterwave.ts';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function withMockedFlutterwave(responses: Response[], run: () => Promise<void>) {
  return async () => {
    const previousFetch = globalThis.fetch;
    const previousSecret = Deno.env.get('FLW_SECRET_KEY');
    let responseIndex = 0;
    Deno.env.set('FLW_SECRET_KEY', 'test-secret');
    globalThis.fetch = async () => {
      const response = responses[responseIndex];
      responseIndex += 1;
      if (!response) throw new Error('Unexpected Flutterwave request.');
      return response;
    };
    try {
      await run();
      assert(responseIndex === responses.length, 'Expected every mocked Flutterwave response to be used.');
    } finally {
      globalThis.fetch = previousFetch;
      if (previousSecret === undefined) Deno.env.delete('FLW_SECRET_KEY');
      else Deno.env.set('FLW_SECRET_KEY', previousSecret);
    }
  };
}

Deno.test('recovers the matching Flutterwave subaccount after a duplicate response', withMockedFlutterwave([
  new Response(JSON.stringify({
    status: 'error',
    message: 'A subaccount with the account number and bank already exists',
  }), { status: 400 }),
  new Response(JSON.stringify({
    status: 'success',
    data: [{
      subaccount_id: 'RS_existing',
      account_bank: 'OPAY',
      account_number: '0123456789',
      business_name: 'Different display name',
      business_email: 'previous@example.test',
    }],
  }), { status: 200 }),
], async () => {
  const result = await createOrReuseSubaccount({
    account_bank: 'OPAY',
    account_number: '0123456789',
    business_email: 'new@example.test',
  }, ' Joshua   Example ');
  assert(result.subaccountId === 'RS_existing', 'Expected the existing subaccount reference.');
  assert(result.reused, 'Expected the duplicate subaccount to be reused.');
}));

Deno.test('does not reuse a duplicate subaccount with a different verified account owner', withMockedFlutterwave([
  new Response(JSON.stringify({
    status: 'error',
    message: 'A subaccount with the account number and bank already exists',
  }), { status: 400 }),
  new Response(JSON.stringify({
    status: 'success',
    data: [{
      subaccount_id: 'RS_existing',
      account_bank: 'OPAY',
      account_number: '0123456789',
      account_name: 'Different Account Owner',
      business_name: 'Joshua Example',
      business_email: 'lecturer@example.test',
    }],
  }), { status: 200 }),
], async () => {
  let error: unknown;
  try {
    await createOrReuseSubaccount({
      account_bank: 'OPAY',
      account_number: '0123456789',
      business_email: 'lecturer@example.test',
    }, 'Joshua Example');
  } catch (caught) {
    error = caught;
  }
  assert(error instanceof Error && error.message.includes('account owner'), 'Expected a safe ownership conflict.');
}));
