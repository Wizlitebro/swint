# Swint' Institutional Adoption Document

**Prepared for:** Rector and ICT Director  
**Purpose:** Institutional approval, deployment, and payment-policy discussion  
**Date:** 22 December 2026

## 1. Executive summary

Swint' is a school-focused digital payment and receipt platform designed to reduce scams, confusion, and untraceable collections. It gives students a clear payment item, a verified payment provider, a live payment status, and a receipt that can be checked by an authorised verifier.

For an institution, Swint' provides:

- A central record of who paid, what they paid for, when they paid, and which provider processed it.
- Institution, faculty/school, department, programme, cohort, course, collector, and payment-purpose context.
- Server-verified payment confirmation instead of relying on a student's browser message.
- Digital receipts and rotating QR verification.
- Role-based administration, institution-level controls, passkey protection for administrators, and audit trails.
- A payment workflow that is designed to be fast, traceable, and resistant to duplicate or forged confirmations.

The proposed production setup uses:

1. **Firebase** for web hosting and account authentication.
2. **Supabase** for PostgreSQL data, server-side Edge Functions, storage, and realtime updates.
3. **A private institutional domain** for a trusted, branded address.
4. **Paystack, OPay, and/or Flutterwave** for regulated payment processing.

> **Important security wording:** “92% hack-proof” is a marketing target, not a mathematical guarantee or certification. Swint' should be described as **“designed for approximately 92% attack resistance”** only after an independent penetration test verifies that target. No security certification or penetration-test report is currently present in the repository.

## 2. The problem Swint' solves

Institutions commonly face:

- Fake payment screenshots and edited receipts.
- Students paying the wrong account or the wrong purpose.
- Collection by unauthorised individuals.
- No reliable central record of dues or course payments.
- Delays when staff manually confirm payments.
- Difficulty distinguishing an actual provider confirmation from a user-supplied claim.
- Weak accountability when payment records are edited without a trace.

Swint' does not ask users to trust a screenshot. It uses the payment provider's own status API and signed webhook signals to confirm the transaction before changing the payment to **paid**.

## 3. What the platform does

### 3.1 For students

- Signs in with Firebase-supported authentication.
- Sees the institution, purpose, amount, collector, course, programme, and cohort.
- Chooses an enabled payment provider.
- Starts a provider-hosted checkout.
- Receives a live status update.
- Gets a digital receipt after a verified successful payment.
- Can open a rotating, short-lived QR code on the receipt.

### 3.2 For lecturers and course representatives

- Creates and manages approved collection items.
- Defines the payment purpose and eligible academic audience.
- Chooses enabled payment providers.
- Views payment records associated with the collection.
- Uses institution-controlled invitations and role checks.

### 3.3 For institution administrators

- Controls institution users and academic structures.
- Reviews payment and collection activity.
- Uses institution-scoped access.
- Can manage announcements and support requests.
- Receives passkey enforcement for administrator accounts.

### 3.4 For the Super Admin

- Controls platform-wide settings.
- Reviews aggregate payment information.
- Manages institutions and protected workflows.
- Uses stronger administrator authentication controls.

## 4. Payment speed and confirmation flow

### 4.1 What “fast” means

Swint' is designed to make the payment status available quickly, while preserving correctness:

1. The student starts checkout.
2. Swint' creates a unique payment reference.
3. The provider-hosted checkout opens.
4. The provider processes the payment.
5. A webhook arrives, or the student presses **Check again**.
6. Swint' asks the provider's status API directly.
7. Swint' checks the provider result, currency, and amount.
8. Only then does Swint' mark the payment as **success**.
9. The student receives a live status update and receipt.

The user interface can update quickly because provider webhook signals are listened to, and the status endpoint also performs a direct provider check. The platform therefore does not need to wait for a manual staff confirmation.

### 4.2 Webhook handling

The platform listens for provider webhook signals:

- **Paystack:** verifies the `x-paystack-signature` HMAC signature before processing the event.
- **Flutterwave:** verifies the configured webhook secret hash.
- **OPay:** verifies the signed callback body before reading its reference.

Webhook events are treated as **notifications**, not final proof. A valid webhook can trigger a status check, but Swint' still asks the payment provider's API for the current transaction status.

### 4.3 Provider API verification before “paid”

The server's `settle()` workflow is the only place a payment becomes `success`.

It:

- Reads the payment by its server-created provider reference.
- Asks the provider to verify the transaction.
- Checks that the provider's status is successful.
- Checks that the currency is NGN.
- Checks that the provider amount equals the Swint' total.
- Calls the protected `finalize_payment` database function.
- Uses database uniqueness rules to prevent a second successful payment for the same item and payer.

If the amount or currency does not match, the payment is flagged as `amount_mismatch` and is not marked paid.

### 4.4 Why this is safer than trusting a browser or screenshot

The browser cannot directly change a payment to `success`. The browser only sends a reference and asks the server to check the provider. The server uses provider credentials that remain in Supabase secrets and performs the final check.

This prevents a forged success message, edited screenshot, or browser-side status manipulation from becoming an accepted payment.

### 4.5 Speed versus certainty

Swint' prioritises **fast confirmation with verification**, not instant unverified confirmation. A payment may temporarily remain `initiated` or `pending` while the provider is settling it. A webhook or a manual “Check again” action can cause a fresh provider lookup.

This avoids the dangerous alternative of marking a payment paid merely because the checkout page redirected successfully.

## 5. QR receipt design

### 5.1 What the QR contains

The QR does not contain the student's personal details or a permanently reusable receipt identifier.

The receipt page requests a short-lived signed token from the server. The token:

- Contains only the payment ID.
- Is signed with the server secret.
- Has an audience of `swint-qr`.
- Has a 40-second lifetime.
- Is refreshed roughly every 30 seconds.

The QR encodes the verification URL plus that short-lived token.

### 5.2 How it is rendered

The receipt page uses the `qrcode` library to create a high-error-correction matrix. It then:

- Draws a high-contrast dark/white QR matrix.
- Adds a solid white quiet zone.
- Uses rounded finder patterns.
- Places the Swint' favicon in the centre.
- Clears a protected circular area before drawing the logo.
- Exports the result as a PNG for display.

The high error-correction level and protected logo area help the code remain scannable even with the branded centre mark.

### 5.3 How verification works

The verifier opens `/verify` and submits the token to the verification function. The server:

- Checks the token signature.
- Checks the audience.
- Checks the expiration time.
- Checks the payment ID.
- Loads the current payment record.
- Accepts the QR only when the current payment status is `success`.

The verifier therefore sees the current database status, not merely the content of an old QR image.

## 6. Security and fraud controls

### 6.1 Controls already implemented

- **Server-side provider credentials:** secrets remain in Supabase Edge Function secrets.
- **Webhook signature verification:** provider events are authenticated before processing.
- **Direct provider API re-check:** webhook content is not enough to mark a payment paid.
- **Amount and currency checks:** mismatches are flagged.
- **Protected database finalisation:** only the service role can call the payment-finalisation function.
- **Idempotency:** duplicate success attempts are safely handled.
- **Database uniqueness:** only one success and one in-flight payment is allowed per payer/item.
- **Row Level Security:** database tables are protected by role and ownership policies.
- **Role-based access:** payer, payee, institution admin, and Super Admin access are separated.
- **Passkey protection:** administrator accounts can be required to register a passkey.
- **Payment status audit:** status changes are recorded with source role and actor data.
- **Short-lived QR tokens:** QR data expires quickly and is refreshed.
- **Sensitive secret handling:** provider and signing secrets are not placed in frontend environment variables.
- **Account disabling and protected workflows:** disabled accounts and unsafe administrative actions are blocked.

### 6.2 What “92% hack-proof” should mean in a pitch

If the institution requires a single headline, use:

> **“Swint' is designed for approximately 92% attack resistance across the main payment and account-threat categories.”**

Then explain that the number is an internal risk-management target based on the controls above. It is not a promise that a successful attack is impossible.

Before making a public or contractual claim:

1. Commission an independent penetration test.
2. Test authentication, authorization, webhook validation, payment finalisation, QR verification, and database policies.
3. Test the production domain and deployed Edge Functions.
4. Record the test result and remediation.
5. Publish a defensible percentage or, preferably, a pass/fail security assurance statement.

No platform should be described as “100% hack-proof.”

## 7. Infrastructure and operational responsibility

### 7.1 Firebase

Firebase is used for:

- Hosting the React/PWA frontend.
- Firebase Authentication and Google sign-in.
- Production domain/SSL support.

For a normal school deployment, Firebase Hosting and Authentication should normally remain within the no-cost or low-cost usage tier. Phone authentication and unusually high usage may incur charges.

### 7.2 Supabase

Supabase is used for:

- PostgreSQL database and Row Level Security.
- Edge Functions for payment, webhook, QR, passkey, and administrative workflows.
- Storage for approved media and account assets.
- Realtime updates.

The Supabase **Free** tier is suitable for a demonstration or temporary pilot but pauses inactive projects after one week. It is not recommended as the permanent institution tier.

The Supabase **Pro** tier begins at approximately **$25/month** and includes a Micro compute credit. One production project normally costs approximately **$25/month** before overage. Additional compute, storage, egress, backups, or custom-domain add-ons can increase the bill.

### 7.3 Private domain

A private domain should be used instead of a temporary Firebase address. A typical `.com`, `.org`, `.ng`, or institutional domain costs approximately **$10–$30 per year**, depending on the registrar and extension.

The domain must:

- Have HTTPS/SSL.
- Be added to Firebase Hosting.
- Be added to Firebase Authentication's authorised domains.
- Be configured as the canonical application origin.
- Be updated in WebAuthn/QR and provider callback settings when required.

### 7.4 Estimated monthly budget

| Deployment | Estimated infrastructure |
|---|---:|
| Demonstration / short pilot | $0–$25/month, plus domain |
| Normal production school | $25–$50/month, plus domain |
| Larger/high-traffic deployment | $50–$150+/month, based on compute, storage, egress, and backups |

These are planning ranges, not vendor quotations. Actual cost depends on:

- Number of users and active sessions.
- Database growth and backup requirements.
- Media storage and egress.
- Edge Function volume.
- Supabase compute size.
- Firebase usage.
- Registrar and domain extension.
- Currency exchange and tax.

Payment-provider transaction fees are separate and must be confirmed with the selected provider before launch.

## 8. Recommended Swint' transaction fee

### 8.1 Current platform capability

The current platform supports:

- A percentage fee, or
- A flat fee, with an optional number of free successful sales.

The current launch configuration in the repository is:

- **₦50 flat fee after 100 successful sales**.

The platform can also switch to a **0.1% percentage mode** because the fee settings support both modes, but that is not the current launch configuration.

The current fee-bearing policy is set to the **payee** in the launch migration, meaning the collector bears the platform fee by default.

### 8.2 Recommended school launch policy

For a clear institutional pitch, propose:

- **₦50 flat fee per successful payment** for low-value dues and collections.
- **1% fee capped at ₦200** for larger payments.
- **No fee for the first 100 successful sales** during the pilot.
- **A visible fee breakdown before checkout**.
- **A clear statement of who bears the platform fee**.

This policy is easier for students and collectors to understand than a small percentage that produces tiny amounts. A cap prevents an excessive charge on high-value payments.

> The current code supports flat or percentage pricing, but the proposed tiered ₦50/1%-capped policy would require a policy change or a new configuration layer. It should not be presented as already implemented.

### 8.3 Alternative simple policy

If the institution wants the simplest model:

- **₦50 per successful payment**, paid by the collector.
- First 100 successful sales free.
- Provider fees are separately disclosed.

This is close to the current repository's flat-fee configuration and is easier to deploy.

### 8.4 Fee principles

- Never hide the fee.
- Never change the fee after checkout begins.
- Show item amount, Swint' fee, provider fee estimate, and total before payment.
- Reconcile provider fees and Swint' fees separately.
- Keep the fee policy consistent across an institution.
- Review the fee after three months using real volume and support costs.

## 9. Institutional approval checklist

Before signing off:

1. Approve the institution's domain and ownership.
2. Approve Firebase and Supabase account ownership.
3. Confirm who owns the production credentials.
4. Approve the payment providers.
5. Approve the fee and fee-bearer policy.
6. Approve the academic structures and eligible payers.
7. Approve administrator passkey requirements.
8. Approve data-retention and backup policy.
9. Approve incident-response and support contacts.
10. Commission a penetration test before a public launch.
11. Run a controlled pilot with a limited collection item.
12. Confirm provider settlement and payout schedules.

## 10. Suggested pitch to the Rector and ICT Director

> “Swint' is a school-owned digital collection system that replaces untraceable screenshots and informal transfers with verified provider confirmations, clear payment purposes, central records, and verifiable receipts. A payment is marked paid only after Swint' checks the provider's API and validates the amount and currency. Webhooks make the process fast, but webhook signals are not trusted alone. The QR receipt is short-lived and verified against the current payment record. We propose Firebase for hosting and authentication, Supabase for the database and server logic, a private domain for trust, and a paid production Supabase tier to avoid the pause and limits of the free tier.”

> “For a pilot, we recommend a simple ₦50 flat platform fee after 100 successful transactions, with the fee and provider charge shown before checkout. We will review the fee after real usage. The proposed infrastructure budget is approximately $25–$50 per month, plus a private domain, with payment-provider charges handled separately.”

> “We should describe the platform as designed for approximately 92% attack resistance, not as 100% hack-proof. We will validate that claim with an independent penetration test before the public launch.”

## 11. Honest limitations

- A percentage cannot prove that a system is “92% hack-proof.”
- Provider APIs and webhooks remain external dependencies.
- A verified payment does not prove the payer is the intended student unless account and identity controls are also enforced.
- A QR code proves that a current payment record is successful; it does not prove the person presenting it is the original payer.
- A private domain and HTTPS improve trust but do not replace security testing.
- Supabase and Firebase are third-party services, so their status and policy changes can affect availability.
- The institution must maintain credentials, backups, incident response, and access reviews.

## 12. Implementation evidence in this repository

The following existing implementation areas support the claims in this document:

- [`supabase/functions/_shared/providers.ts`](supabase/functions/_shared/providers.ts) — provider status verification and protected finalisation.
- [`supabase/functions/_shared/gateways/paystack.ts`](supabase/functions/_shared/gateways/paystack.ts) — Paystack verification and webhook signature.
- [`supabase/functions/_shared/gateways/flutterwave.ts`](supabase/functions/_shared/gateways/flutterwave.ts) — Flutterwave verification and webhook hash.
- [`supabase/functions/_shared/gateways/opay.ts`](supabase/functions/_shared/gateways/opay.ts) — OPay callback signature and status lookup.
- [`supabase/functions/paystack-webhook/index.ts`](supabase/functions/paystack-webhook/index.ts) — Paystack webhook handling.
- [`supabase/functions/flutterwave-webhook/index.ts`](supabase/functions/flutterwave-webhook/index.ts) — Flutterwave webhook handling.
- [`supabase/functions/opay-webhook/index.ts`](supabase/functions/opay-webhook/index.ts) — OPay webhook handling.
- [`supabase/functions/pay-status/index.ts`](supabase/functions/pay-status/index.ts) — direct server-side status check.
- [`supabase/functions/qr-token/index.ts`](supabase/functions/qr-token/index.ts) — short-lived signed QR token.
- [`supabase/functions/verify-qr/index.ts`](supabase/functions/verify-qr/index.ts) — QR signature and current payment check.
- [`src/pages/Receipt.jsx`](src/pages/Receipt.jsx) — QR rendering and refresh.
- [`supabase/migrations/085_admin_passkey_policy_and_payment_status_audit.sql`](supabase/migrations/085_admin_passkey_policy_and_payment_status_audit.sql) — passkey enforcement and payment status audit.
- [`supabase/migrations/076_platform_fee_accounting.sql`](supabase/migrations/076_platform_fee_accounting.sql) — platform fee accounting.
- [`supabase/migrations/035_launch_flat_fee_pricing.sql`](supabase/migrations/035_launch_flat_fee_pricing.sql) — flat-fee launch policy.
- [`SETUP.md`](SETUP.md) — deployment and secret-management instructions.

## 13. Final recommendation

Approve a controlled institutional pilot with:

- Supabase Pro for the production database and Edge Functions.
- Firebase Hosting and Authentication.
- A private domain.
- One initial payment provider, with additional providers enabled only after reconciliation is proven.
- A simple ₦50 flat platform fee after the first 100 successful sales.
- Independent security testing before full public launch.
- A written incident-response and credential-ownership plan.

This gives the institution a practical, traceable payment system while keeping the claims honest and the launch manageable.
