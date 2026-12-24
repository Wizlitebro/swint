# Swint' setup (step 2)

1. Supabase > SQL editor: run `supabase/migrations/001_schema.sql`.
1b. Then run `supabase/migrations/002_items_reps.sql` (photos bucket, course reps, tighter rules).
2. Supabase > Project settings > API: copy the URL and anon key into `.env` (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY).
2b. Firebase Console > Authentication > Sign-in method: enable Google. Under Authentication > Settings > Authorized domains, add every hostname used to open the app (for example `localhost`, `127.0.0.1`, and the current LAN hostname `192.168.1.178`; do not include a scheme or port). Also add the production hostname before launch. Firebase will reject Google OAuth from any hostname not listed.
3. Set Edge Function secrets (never put these in `.env`):
   supabase secrets set FIREBASE_PROJECT_ID=... SUPER_ADMIN_EMAIL=you@example.com SB_JWT_SECRET=...
   SB_JWT_SECRET is the JWT secret from Project settings > API (legacy JWT secret).
4. Deploy: supabase functions deploy session --no-verify-jwt
5. Sign up with the Super Admin email (verify it). You land in /admin automatically.

## Firebase Hosting deployment

The GitHub workflow in `.github/workflows/deploy-functions.yml` deploys Supabase Edge Functions only. To publish the React app to Firebase Hosting, build it and deploy the Hosting target:

```sh
npm run build
npx firebase-tools deploy --only hosting --project YOUR_FIREBASE_PROJECT_ID
```

`firebase.json` serves the generated `dist` directory and rewrites app routes to `index.html`.

## Passkey sign-in

1. Apply `supabase/migrations/084_passkey_authentication.sql` after the existing migrations.
2. Ensure Supabase Edge Function secrets include `FIREBASE_PROJECT_ID` and a matching Firebase service account, either `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_SERVICE_ACCOUNT_EMAIL` plus `FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY`. The private key must be the full PKCS#8 PEM from the service-account JSON, including the `BEGIN PRIVATE KEY` and `END PRIVATE KEY` lines; literal `\n` line breaks are supported. Keep these credentials server-side.
3. Deploy the function with `supabase functions deploy webauthn --no-verify-jwt --project-ref YOUR_PROJECT_REF`.
4. Passkey enrollment and sign-in currently require the secure canonical origin `https://swint-2027.web.app`. Users first create and verify a regular Swint account, then add or remove passkeys in **My Account**. Email/password and Google remain available. Administrator enrollment deadlines and access enforcement are added by migration 085.

If the production domain changes, update the WebAuthn relying-party ID and expected origin in `supabase/functions/webauthn/index.ts` and the origin checks in `src/pages/Auth.jsx` and `src/components/PasskeyManagement.jsx` before deploying.

## Progressive Web App and offline use

The production build generates `dist/sw.js` and serves the PWA manifest. On the first online visit, the service worker caches the app shell and bundled images; up to 150 images loaded from other hosts are cached as they are viewed. Opening an already viewed route works offline when its app files are cached.

Successful receipts viewed while signed in are saved in that browser for offline viewing (up to 25 recent receipts). The saved copy includes its transaction reference and is tied to the Firebase account that viewed it. It is a historical copy: payment checkout, live status checks, and QR verification still require internet. Use a personal device; clearing browser site data removes these saved copies.

# Step 4: payments

1. Run `supabase/migrations/003_payments.sql`.
2. Add these secrets (Supabase > Edge Functions > Secrets, or `supabase secrets set ...`):
   PAYSTACK_SECRET_KEY     (Paystack dashboard > Settings > API keys. Use the TEST key first)
   OPAY_MERCHANT_ID, OPAY_PUBLIC_KEY, OPAY_SECRET_KEY   (OPay merchant dashboard, sandbox first)
   OPAY_BASE_URL           (required: https://testapi.opaycheckout.com for sandbox; https://liveapi.opaycheckout.com for live)
   APP_URL                 (http://localhost:5173 while testing; https://swint-2027.web.app in production)
   In production, set this to `https://swint-2027.web.app` without a route or trailing slash. `pay-init` appends `/pay/return` and `/student` to this value. A localhost value here sends students back to localhost after checkout.
3. Deploy every function:
   supabase functions deploy pay-init pay-status paystack-webhook opay-webhook qr-token verify-qr payout --no-verify-jwt
4. Paystack dashboard > Settings > API Keys & Webhooks > Webhook URL:
   https://<your-project-ref>.supabase.co/functions/v1/paystack-webhook
   (OPay's callback URL is sent with each payment, nothing to configure.)
5. Test with Paystack's test cards before going live.

# Step 5: Super Admin and legacy level tracking

1. Run `supabase/migrations/004_admin.sql`.
2. Redeploy the session function (this legacy version saves a student's numeric level):
   supabase functions deploy session --no-verify-jwt
3. Migration 013 replaces this level selector with Super Admin-managed Programme and Class/Cohort choices. Keep this migration in order for existing installations.

# Step 6: course joining, legal pages, readable font

1. Run `supabase/migrations/005_courses_join.sql`.
2. Redeploy the payment starter (it now checks the student joined the course):
   supabase functions deploy pay-init --no-verify-jwt
3. Fill in `.env` (website) and `supabase/secrets.env` (server), then:
   supabase secrets set --env-file supabase/secrets.env
4. Edit `src/config.js` with your real support email, X, GitHub and WhatsApp links.
5. Have a lawyer review the text in `src/pages/Legal.jsx` before launch.

# Step 7: lecturer-owned collections

1. Run `supabase/migrations/006_lecturer_collections_only.sql` after the previous migrations.
2. Approved lecturers can publish collection items for their courses. Students and course reps cannot create them.

# Step 8: course-rep invitations

1. Run `supabase/migrations/007_course_rep_invitations.sql` after migration 006. This disables direct course-rep assignment; the invited student must accept the invitation using their existing verified account. Apply `supabase/migrations/020_single_use_course_rep_invites.sql` to make accepted invitation links permanently unusable.
2. No email-service credentials are required. The Edge Function creates a single-use invitation link and the lecturer’s device opens a prefilled `mailto:` draft for them to send. `INVITE_APP_URL` is optional; it defaults to the production site URL and can be set for local testing.
3. Deploy the Edge Functions:
   `supabase functions deploy invite-course-rep accept-course-rep list-course-rep-invitations --remote=nuukknqtpugtknqyygbp --no-verify-jwt`
4. In the lecturer dashboard, invite an existing student at the same school and course cohort. The lecturer sees the invited student's name beside the course code while the invitation is pending. Review and send the draft from the lecturer’s email app. The current rep remains active until the invitee accepts; replacing a rep closes that rep's open items.

The campus-payment illustration is bundled locally; the app does not fetch artwork from a third-party host at runtime.

# Step 9: student institution and department updates

1. Run `supabase/migrations/008_student_academic_profile_edits.sql` after migration 007.
2. Deploy the updated session function, which now saves a department selected during student onboarding:
   `supabase functions deploy session --remote=nuukknqtpugtknqyygbp --no-verify-jwt`
3. Students can change their institution and/or department up to three times. Institution changes are blocked while they are a course rep; old course enrollments are removed when they change institution. Payment history remains unchanged.

# Step 10: site settings, themes, and testimonials

1. Run `supabase/migrations/009_site_customization.sql` after migration 008, then run `supabase/migrations/010_update_brand_marquee.sql`.
2. The Super Admin's **Site settings** tab controls the global theme, landing headline and introduction, footer contact details, social links, and bank/payment-provider ticker.
3. Choose **Warm Gradient** (the default) or **Sky Blue**. The selected global theme applies to the public landing page and every user dashboard; only Super Admins can change it.
4. Both options are stored in the existing `site_settings` row. Theme simplification requires no database migration. Legacy institution theme columns and per-user color-mode fields remain in the database for compatibility but are no longer read or updated by the app.
5. Add testimonials only when you have a real quote and permission to publish it. New entries stay as drafts until you publish them; the landing page does not display invented reviews.
6. The footer defaults to `builds2027@gmail.com` and WhatsApp `+234 813 798 1597`. Social profile icons stay unlinked until their URLs are entered in Site settings.
7. The two-row marquee uses the single brand lineup saved by migration 010 in both rows; the second row moves in the opposite direction. It includes banks, payment providers, and Federal Polytechnic Nekede. Only names with bundled artwork are shown; logos retain their brand colors on transparent backgrounds and identify brands only, not endorsements or a promise that a provider is enabled.
8. Logo sources and reuse terms are documented in `public/bank-logos/LICENSE.md`.
9. To propagate favicon changes, apply `supabase/migrations/083_realtime_site_settings.sql` and deploy `supabase functions deploy site-manifest --remote=nuukknqtpugtknqyygbp --no-verify-jwt`. Open browser tabs update from the site-settings realtime event; installed-app icon refresh timing is controlled by each browser/OS, and existing iOS home-screen icons may need to be added again.

# Step 11: Admin and lecturer account workflows

1. Run `supabase/migrations/011_admin_portal_workflows.sql` after migrations 009 and 010.
2. Deploy the updated session and Edge Functions (the shared authorization helper now rejects disabled accounts):
   `supabase functions deploy session pay-init pay-status paystack-webhook opay-webhook qr-token verify-qr payout invite-course-rep accept-course-rep list-course-rep-invitations --no-verify-jwt`
3. Dashboard navigation is available from the blurred top-bar hamburger menu. Super Admin sections also stay at the top and open from a hamburger menu.
4. The **People** section can move a lecturer to an active institution, optionally archiving their unarchived items. Disabling access retains data and can be reversed. Permanent deletion is separately protected by three matching answers and removes the account's linked Swint records.
5. Lecturers can change their own institution under **Account**, and must choose whether to keep existing items active at their prior institution or archive them.
6. Archived items with no payment records can be permanently deleted after confirming the item title, item ID, and the exact phrase `DELETE PERMANENTLY`. Any item referenced by a payment is retained to preserve receipts.
7. **Site settings** now supports uploading landing and sign-in/onboarding illustrations to the public `site-assets` bucket. Only Super Admins can upload or delete those assets. Use JPG, PNG, or WebP up to 5 MB.
8. File selection is styled in the lecturer item form and Admin illustration controls. Paystack and OPay are displayed with local logos; Flutterwave uses a text wordmark.
9. Super Admin overview shows daily payment-amount candlesticks from recent successful transactions, compact payer-count lines by school, and payment-provider totals. Analytics and payment-query errors are shown in the dashboard instead of leaving it on a loading state.

# Step 14: legacy theme fields and permanent account deletion

1. Run `supabase/migrations/014_tenant_themes_and_account_deletion.sql` after migration 013 when setting up the protected account-deletion function. Its legacy institution theme columns are retained but no longer used by the app.
2. Set the global theme in Super Admin → **Site settings**. The public page and all user accounts share the selected Warm Gradient or Sky Blue appearance. Institution branding controls only logos and landing ticker entries.
3. No database migration is needed to simplify themes. Do not drop the legacy theme or color-mode columns; existing installations can leave them untouched.
4. Permanent deletion removes the selected Supabase profile, payout details, linked courses, items, photos, and Swint payment rows. Delete the user's Firebase Authentication account separately before removing their Supabase profile. The Edge Function does not need Google service-account credentials; it uses the Supabase service role and verifies the caller is a Super Admin. The UI asks for one confirmation. Deletion remains blocked while there are pending/flagged payments or an unpaid OPay payout. It does not reverse payments or erase records held by Paystack, OPay, or banks.
5. Deploy the Supabase-only cleanup function with the existing custom session-token check:
   `supabase functions deploy admin-delete-account --no-verify-jwt --project-ref YOUR_PROJECT_REF`
6. If storage or database cleanup fails, the Admin UI reports the failing step. The profile may remain disabled while cleanup is incomplete; resolve the reported issue and retry.

# Step 12: Institution, faculty/school, and department directory

1. Run `supabase/migrations/012_institution_academic_hierarchy.sql` after migration 011.
2. The initial profile hierarchy is **Institution → Faculty or School → Department**. Faculty and School are alternate unit types at the same level.
3. Before new students or lecturers can complete onboarding, sign in as Super Admin and open **Academic directory**. For each active institution, add its faculties or schools, then add each unit's departments. Approved lecturers can manage their own institution's directory after migration 015.
4. Existing department records are kept under an **Unassigned departments** school unit when the migration runs. Add the correct faculty/school entries; existing users can select their correct unit and department under their account settings.
5. Redeploy the session function so onboarding verifies the institution, faculty/school, and department IDs:
   `supabase functions deploy session --no-verify-jwt --project-ref YOUR_PROJECT_REF`
6. Students and lecturers choose institution, faculty/school, and department during onboarding. The server verifies that each selection belongs to its parent.

# Step 13: programmes, cohorts, and payment audiences

1. Run `supabase/migrations/013_programme_and_student_cohorts.sql` after migration 012.
2. Initially, use Super Admin → **Academic directory** to add each department's programmes and each programme's class/cohort entries. After migration 015, approved lecturers can manage these entries from **Lecturer → Academic directory**. A cohort name can include the class and academic year, for example `ND II · 2026/27`; there is no separate level field in the new profile flow.
3. Students choose **Institution → Faculty/School → Department → Programme → Class/Cohort** during onboarding and can update it under **Student → Account**. Lecturers' profiles stop at Department.
4. Lecturers assign a Programme and Class/Cohort to each course in **Courses**. Existing courses can be assigned a target there too. Every new payment item inherits and snapshots that course target.
5. Students only see courses and course payment items for their selected cohort. A payment item shows its purpose, course, lecturer, collector, institution, faculty/school, department, programme, and cohort so students can tell what they are paying for and who receives it.
6. Existing open course items without a verified cohort are closed by this migration; their records and receipts are retained. Set a target on each legacy course before publishing new items. Existing course-item payment history remains intact.
7. Redeploy `session`, `pay-init`, `invite-course-rep`, and `verify-qr` so onboarding, checkout, course-rep invitations, and receipt verification enforce/show the programme and cohort:
   `supabase functions deploy session pay-init invite-course-rep list-course-rep-invitations verify-qr --no-verify-jwt --project-ref YOUR_PROJECT_REF`
8. If onboarding still reports “Choose your level,” the deployed `session` function is older than this registration flow. Confirm migration 013 has been applied, redeploy `session`, then sign in with the same account and complete onboarding again; do not create a second account.
9. Migration 065 changes programme/cohort progression to a student-requested move: students choose an active programme and cohort in their current department from **Student → Account**, then the General Course Rep assigned to their current cohort approves or declines it. The move takes effect only after approval; reps can view students registered in their assigned programme/cohort but cannot initiate moves for them.

# Step 15: lecturer-managed academic directory

1. Run `supabase/migrations/015_lecturer_academic_directory.sql` after migration 014.
2. Deploy the updated onboarding validator:
   `supabase functions deploy session --no-verify-jwt --project-ref YOUR_PROJECT_REF`
3. Approved lecturers can use **Lecturer → Academic directory** to add and manage faculties/schools, departments, programmes, and classes/cohorts for their institution. They cannot create or change institutions.
4. Removing an entry requires two confirmation prompts. If it is linked to students, courses, items, or another directory level, it is deactivated and its records are preserved; otherwise it is permanently deleted. Deactivated entries can be reactivated from the same directory.

# Step 16: date-based test activity cleanup

1. Run `supabase/migrations/021_admin_activity_cleanup.sql` after migration 020.
2. Deploy the protected cleanup function: `supabase functions deploy admin-wipe-activity --no-verify-jwt --project-ref YOUR_PROJECT_REF`.
3. Super Admin → **Activity cleanup** accepts a local date and time, then permanently removes matching Supabase payment records, receipt links, support requests, course-rep assignments/invitations, enrollments, items, and courses through the current time. Items with older payment history remain so receipts stay intact. The cleanup refuses to run while the range contains initiated/pending or flagged payments, or unpaid held payouts.
4. User accounts, institutions, academic directory entries, site settings, and testimonials are kept. This cleanup does not delete Firebase Authentication users, reverse external payments, or erase payment-provider records. Inspect the selected start time before confirming; the database deletion cannot be undone.

# Step 17: institution administrators and full test reset

1. Run `supabase/migrations/024_institution_admin_workflows.sql` after migration 023, then run `supabase/migrations/025_testing_reset_and_institution_catalog.sql`.
2. Migration 025 adds 20 universities and 10 polytechnics, including Federal Polytechnic Nekede, with editable entries marked `Test Starter`. These are test-data templates, not verified official course catalogs; review them with each institution before production onboarding.
3. Configure a Firebase service account for the same project as `FIREBASE_PROJECT_ID`, with permission to list and delete Firebase Authentication users (`firebaseauth.users.get` and `firebaseauth.users.delete`). Store its complete JSON as the Supabase Edge Function secret `FIREBASE_SERVICE_ACCOUNT_JSON`, or use the existing split secrets `FIREBASE_SERVICE_ACCOUNT_EMAIL` and `FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY`; never put it in `.env`, frontend code, or a `VITE_` variable. The reset will not start if these credentials are missing or invalid.
4. Deploy the custom-session-protected functions:
   `supabase functions deploy create-institution-admin-invite accept-institution-admin-invite admin-reset-testing-data --no-verify-jwt --project-ref YOUR_PROJECT_REF`
5. Super Admin → **Institution Admins** prepares a single-use invitation and opens a prefilled email draft. Swint does not send it; the Super Admin reviews it and presses **Send** in their email app. Invitees must verify the invited email and create a dedicated Swint account.
6. To start over, use Super Admin → **Activity cleanup** → **Reset all test data** and type `RESET SWINT TEST DATA`. The reset preserves all Super Admin accounts, institutions, site settings, and testimonials; removes all other Firebase accounts and Swint activity/directory rows; and restores the test-starter catalog. It does not reverse or delete Paystack, OPay, or bank records.

## Social link previews

The public page declares Open Graph and Twitter metadata in `index.html` and serves the 1200×630 branded preview image from `public/social-card.png`. The card matches the currently configured landing-page palette and uses the Fraunces wordmark with Swint's straight-apostrophe (`'`) mark. Because social previews use a static image, regenerate the card if the site theme changes. After deploying, social platforms may need their link-preview debugger or cache refresh before showing it for a URL they have already crawled.

## Replace the public illustrations

The default image paths are set in `src/siteSettings.jsx`. To replace the bundled artwork, overwrite the matching file in `public/illustrations/` and keep its filename:

| Page | File |
| --- | --- |
| Landing page | `public/illustrations/landing.png` |
| Sign-in | `public/illustrations/sign-in.png` |
| Registration | `public/illustrations/registration.png` |
| Course-rep invitation | `public/illustrations/course-rep-invite.png` |

The source illustrations you provided are JPEGs; the bundled files are PNG conversions so the black backgrounds could be removed. JPEG cannot store transparency. To keep the transparent result, convert your chosen JPEG to a transparent PNG and overwrite the matching `.png` file, then rebuild and redeploy. Do not just rename a `.jpg` to `.png`.

If you want to keep the original JPEG, put it in `public/illustrations/` with its real `.jpg` or `.jpeg` extension and update the matching path in `DEFAULT_SITE_SETTINGS.illustrations` in `src/siteSettings.jsx` (for example, change `/illustrations/landing.png` to `/illustrations/landing.jpg`). Or use Admin → **Global site appearance and content** to upload it directly; JPG/JPEG, PNG, and WebP are accepted (up to 5 MB). An uploaded Admin image is saved as a custom URL and takes precedence over the bundled file. The current landing illustration uses a saved Supabase Storage URL, so replacing a local file alone will not change that image until you upload the replacement in Admin or change the saved setting to the local path.

# How Paystack, OPay, and Flutterwave payments work

The browser asks the `pay-init` Edge Function to start a payment; the function creates a pending record and calls the selected provider using server-side secrets. The browser is redirected to that provider's checkout. Swint does not mark a payment as paid just because the browser returned: `pay-status` or a provider webhook verifies the transaction with the gateway and checks the amount before settling it.

1. Create merchant accounts for the providers you want to use, and use test/sandbox credentials first.
2. Put `PAYSTACK_SECRET_KEY`, `OPAY_MERCHANT_ID`, `OPAY_PUBLIC_KEY`, `OPAY_SECRET_KEY`, `OPAY_BASE_URL`, `FLW_SECRET_KEY`, `FLW_WEBHOOK_SECRET_HASH`, and `APP_URL` in Supabase Edge Function secrets (or a local, untracked `supabase/secrets.env`). OPay requires real merchant, public, and secret keys; empty or placeholder values cannot start or verify payments. The Paystack webhook signature is checked with `PAYSTACK_SECRET_KEY`; there is no separate `PAYSTACK_WEBHOOK_SECRET`. Keep secrets out of `.env`, frontend code, and any `VITE_` variable. The browser only needs the Supabase URL and public anon key.
3. For OPay testing, use `https://testapi.opaycheckout.com`; use `https://liveapi.opaycheckout.com` only after going live. Set `APP_URL` to the exact local app origin while testing (for example `http://localhost:5173`) and to the public site URL in production:
   `supabase secrets set APP_URL=https://swint-2027.web.app --remote=nuukknqtpugtknqyygbp`
4. Upload the secrets to the intended project with `supabase secrets set --env-file supabase/secrets.env --project-ref YOUR_PROJECT_REF`.
5. Deploy the payment functions from Step 4 and point Paystack's webhook URL to `https://YOUR_PROJECT_REF.supabase.co/functions/v1/paystack-webhook`. OPay receives its callback URL in the payment request.
6. Make a small test payment and confirm it appears as successful only after the provider confirms it. OPay collections are held for the Super Admin to mark as paid out to the collector.
7. The receipt QR contains a short-lived verification token and refreshes every 30 seconds. A small Swint' mark is centered on it; high error correction helps scanners read the code.
8. For dashboard support requests, run `supabase/migrations/018_support_requests.sql` after migration 017.
9. For public receipt sharing, run `supabase/migrations/019_receipt_shares.sql` after migration 018, then deploy `receipt-share`, `receipt-share-view`, and the updated `qr-token` functions with `--no-verify-jwt`. Share URLs contain a random 256-bit bearer token stored only as a hash; the payer can disable all links for a receipt. Anyone with an active link can view the full receipt and its rotating verification QR. Shared pages send `noindex` directives and are excluded from search results, but the link should still be treated as public.

## Enable Paystack for a collection

1. In Supabase, set `PAYSTACK_SECRET_KEY` under **Project Settings → Edge Functions → Secrets**. Use the Paystack **test secret key** while testing. Never put this secret in `.env`, a `VITE_` variable, or frontend code.
2. Deploy the payout and payment functions to the same Supabase project as the site:
   `supabase functions deploy payout pay-init --no-verify-jwt --project-ref YOUR_PROJECT_REF`
   The bank picker calls `payout`; checkout calls `pay-init`.
3. In the lecturer dashboard, open **Payments → Add bank account**. Pick a bank and enter the account number. Swint asks Paystack to verify the account name before saving it as a Paystack subaccount.
4. When creating an item, leave **Paystack** checked and uncheck **OPay** under **Payment methods** to make that item Paystack-only. This setting is per item; existing items are not changed.
5. If the bank list fails, the form now reports an error and offers a retry instead of displaying “Loading banks…” indefinitely. Check that the payout function is deployed, the secret is present and valid, and the `payout` function logs show a successful Paystack `/bank` response.
6. For real collections, finish Paystack account verification and replace the test secret with the live secret in Supabase. Deploy `payout` and `pay-init` against the same project and test a small payment.

Before going live, replace test credentials with live credentials and rotate any provider or Supabase secrets that may have been exposed.

## Walk through a Paystack test payment

1. In the Paystack dashboard, switch to **Test Mode** and copy the **Test Secret Key** (starts with `sk_test_`). Do not use a live key for this walkthrough.
2. Use a development Supabase project, not the one serving real payments. In that project's **Project Settings → Edge Functions → Secrets**, set `PAYSTACK_SECRET_KEY` to the test key and `APP_URL` to `http://localhost:5173`. Never paste the key into the website `.env`, browser, or source code.
3. Deploy the payment functions to that same Supabase project:  
   `supabase functions deploy payout pay-init pay-status paystack-webhook --no-verify-jwt --project-ref YOUR_PROJECT_REF`
4. In the Paystack dashboard's **Test Mode** settings, set the webhook URL to `https://YOUR_PROJECT_REF.supabase.co/functions/v1/paystack-webhook`. This lets Paystack notify the app; the app also independently verifies the transaction before marking it paid.
5. In Swint, use a separate test lecturer/collector and student account. Approve the lecturer, add a payout account using Paystack-supported test details, and create an item with **Paystack enabled**. The student must be eligible for that item and must not be its collector.
6. Sign in as the student, start the payment with Paystack, then use a card number, expiry, CVV, and any required OTP from Paystack's official **Test Payments** documentation. These are simulation details only; never enter a real card. The test checkout must be in Test Mode.
7. Return to Swint and wait for confirmation. Check the student receipt and the Paystack **Test Mode** transaction list. Swint should show Paid only after its server-side Paystack verification succeeds. Also test a declined test scenario to check the failure path.
8. Before accepting real payments, change `PAYSTACK_SECRET_KEY` to the **Live Secret Key** only in the production Supabase project's Edge Function secrets, configure that project's live webhook URL in Paystack Live Mode, and verify a small real transaction. Do not mix test and live keys or overwrite production secrets while learning.

Paystack-hosted test card details and any test-bank information can change; use the current values in Paystack's official [Test Payments documentation](https://paystack.com/docs/payments/test-payments/).

## Prepare Flutterwave test payments

1. In a development Supabase project, run `supabase/migrations/068_flutterwave_payment_gateway.sql` after the existing migrations.
2. Add `FLW_SECRET_KEY` and `FLW_WEBHOOK_SECRET_HASH` under **Project Settings → Edge Functions → Secrets**. Use Flutterwave test credentials; never add secrets to `.env`, a `VITE_` variable, or frontend code.
3. Deploy `payout`, `pay-init`, `pay-status`, and `flutterwave-webhook` to the same Supabase project. Configure the Flutterwave test webhook URL as `https://YOUR_PROJECT_REF.supabase.co/functions/v1/flutterwave-webhook`.
4. Each collector must open **Where your money goes** and save their bank account after `FLW_SECRET_KEY` is configured. Swint verifies it through Flutterwave and creates a separate Flutterwave subaccount. Account numbers are encrypted before storage and are never sent back to the browser.
5. Enable Flutterwave in **Super Admin → Payments**. When creating an item, select Flutterwave under **Payment methods**. Existing items are not changed.
6. Flutterwave payments stay disabled by default until the Super Admin enables them. Existing checkouts can still settle after a provider is switched off.

## Independent payment gateways and creator drafts

1. Apply `supabase/migrations/069_isolated_payment_gateways.sql` after migration 068. It creates independent Paystack, Flutterwave, and OPay creator-account records, preserves existing subaccount references, adds each item's preferred gateway, and keeps drafts private until published.
2. Deploy `payout`, `pay-init`, `pay-status`, `paystack-webhook`, `flutterwave-webhook`, `opay-webhook`, and `gateway-admin` to the same Supabase project. Keep provider credentials in Supabase Edge Function Secrets; Super Admin → Payments shows only whether each provider's credentials are configured.
3. OPay uses a platform-ledger account and does not create a subaccount. Its callback is checked with OPay's HMAC-SHA3-512 signature and then cross-verified through OPay's signed payment-status API.
4. Paystack, Flutterwave, and OPay availability can be toggled independently in Super Admin → Payments. Collectors configure each provider separately under **Where your money goes**; items can accept multiple configured gateways, with one selected as the preferred checkout option.
5. In the lecturer item form, **Save as Draft** keeps an item private and non-payable. Publish it from **Your items** after selecting an enabled, configured gateway.

## Production account and fee settlement checklist

- **Paystack live access:** Complete verification in the Paystack dashboard for the account type you are legally eligible to use. If you do not have CAC business registration, ask Paystack Support whether an individual or sole-proprietor account can be activated for your use case; do not submit another business's or invented documents. Once Paystack enables Live Mode, copy the Live Secret Key from **Settings → API Keys & Webhooks** into the production Supabase project's Edge Function Secrets as `PAYSTACK_SECRET_KEY`. Never paste it into chat, source code, or a `VITE_` variable. Reconnect collector bank accounts while using the live key so their Paystack subaccounts are created in the live environment.
- **OPay production:** OPay requires an approved merchant account and its merchant ID, public key, and secret/private key. Set all three as Supabase Edge Function Secrets, and explicitly set `OPAY_BASE_URL=https://liveapi.opaycheckout.com` for production (the sandbox URL is `https://testapi.opaycheckout.com`). Super Admin → Payments reports whether OPay credentials are configured and whether the endpoint is live or sandbox. A personal OPay wallet is not a substitute for merchant API credentials.
- **Swint fee:** Super Admin → Fees controls the fee model and who bears it. The fee total in Swint is accounting data; it is not proof that the provider actually settled that amount to Swint. Verify the platform transaction-charge allocation and settlement statement in each provider's merchant dashboard with a small live transaction before relying on fee income. Configure Swint's own settlement bank account in the provider dashboard and reconcile provider statements against Swint payment records.
- **OPay payouts:** OPay is configured as a platform ledger, not an automatic split to each collector. Transfer the collector's net amount from the OPay merchant account using your approved payout process, then use Super Admin → Payments → **Mark as paid out** only after confirming the transfer. That button records the payout in Swint; it does not initiate a bank transfer. Keep the remaining fee amount and payout receipts in your reconciliation records.

Provider documentation: [Paystack split payments](https://paystack.com/docs/payments/split-payments/), [Paystack API keys](https://paystack.com/docs/), [OPay cashier production endpoint](https://documentation.opaycheckout.com/cashier-create.html), [OPay payment status and signing](https://documentation.opaycheckout.com/query-payment-status.html), and [OPay API signature](https://documentation.opaycheckout.com/api-signature.html).

## Step 19: payment and administrator hardening

1. Apply `supabase/migrations/085_admin_passkey_policy_and_payment_status_audit.sql` after migration 084. It blocks new self-assigned General Course Rep onboarding and deactivates assignments without a matching accepted invitation; Institution Admin invitations are restricted to their own institution. It also records payment status changes from that point onward (older history cannot be reconstructed) and adds scheduled admin passkey enforcement.
2. The existing Super Admin must enroll a passkey immediately after this migration. Institution Admins receive 14 days from migration/role assignment. Admin access stays available only on the enrollment screen until a passkey is registered. A device PIN/passcode, biometric unlock, or security key can satisfy the authenticator prompt; Swint does not create or store a separate PIN.
3. Configure `PAYMENT_REMINDER_CRON_SECRET` as a Supabase Edge Function secret and store the same random secret plus the project URL in Supabase Vault:

   ```sql
   select vault.create_secret('https://YOUR_PROJECT_REF.supabase.co', 'swint_project_url');
   select vault.create_secret('YOUR_RANDOM_CRON_SECRET', 'swint_payment_reminder_cron_secret');
   ```

   The migration schedules a dispatcher every 15 minutes. It waits until both Vault entries exist before invoking the reminder function. Keep the cron secret private and never commit it. The Firebase service-account secret used by existing push announcements (`FCM_SERVICE_ACCOUNT_JSON`) must also be configured.
4. Deploy the changed functions, including the shared FCM sender:

   ```sh
   supabase functions deploy session pay-init pay-status create-general-course-rep-invite send-notifications send-payment-reminders --no-verify-jwt --project-ref YOUR_PROJECT_REF
   ```

5. Students can opt in to payment reminders under **My Account → Device notifications**. Reminders are sent 3 days and 1 day before an open item’s deadline, only to opted-in users with active push notifications. The QR image is redesigned; receipt content and layout are unchanged.

## Step 18: platform analytics, alerts, support routing, and lecturer photos

1. In Supabase SQL Editor, manually run `supabase/migrations/026_platform_analytics_announcements_and_profiles.sql` after migrations 024 and 025. It adds active-session metrics, scoped platform announcements, institution-routed support requests and deletion policies, and private lecturer profile-photo storage.
2. The Super Admin's **Platform Analytics** view refreshes each minute and groups recently active accounts by role, institution, and the institution's saved state. It records session activity only; it does not request precise device location.
3. Admins can publish platform, institution, role, or single-account announcements from the Alerts bell. Students and lecturers can choose Swint support or their Institution Admin when sending feedback. Institution Admins can manage their routed inbox.
4. Lecturer onboarding can capture a profile photo with the device camera. The migration creates the public photo bucket and owner-only upload policy required to save it.
5. Screenshot deterrence applies a visible watermark, blocks context-menu saving, and obscures protected lecturer-profile and receipt/QR-verification views when the page loses visibility. Web browsers cannot reliably prevent operating-system screenshots; this is deterrence, not a guarantee. Student dashboard views remain unrestricted.

After building the frontend, deploy Firebase Hosting with:

```sh
npm run build
firebase deploy --only hosting --project swint-2027
```

Apply the SQL migration yourself before relying on announcements, active-user analytics, support routing, or profile-photo uploads.
