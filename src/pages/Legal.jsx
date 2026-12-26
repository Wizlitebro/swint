import { Link } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import Footer from '../components/Footer.jsx';
import { useSiteSettings } from '../siteSettings.jsx';

// DRAFT TEXT. Have a Nigerian lawyer review these before you launch.
const Mail = () => {
  const { settings } = useSiteSettings();
  return settings.supportEmail
    ? <a href={`mailto:${settings.supportEmail}`}>{settings.supportEmail}</a>
    : <span>Contact details are not available right now. Please use the help centre.</span>;
};
const PAGES = {
  privacy: { title: 'Privacy policy', body: (<>
    <p>Swint' lets students pay lecturers and course reps for course items. This page explains what we collect and why. We aim to handle personal data in line with the Nigeria Data Protection Act 2023.</p>
    <h2>What we collect</h2>
    <p>Your name, email address, school, department, level and role. For payments: the item, amount, time, the payment method and a reference from the payment provider. If you collect money, the name and last four digits of your bank account.</p>
    <h2>Optional location sharing</h2>
    <p>If you choose “Share location” while signed in, your browser will ask permission to use your device location. We round coordinates to approximately 10 km and use them only to show aggregated active-user location counts to the Super Admin. We store only your latest rounded location while sharing is enabled. You can stop sharing in the app at any time, which deletes the stored location. If you do not opt in, we do not collect your device location.</p>
    <h2>What we do not collect</h2>
    <p>We never see or store your card number or PIN. Cards and bank details are handled by Paystack, OPay and Flutterwave.</p>
    <h2>How we use it</h2>
    <p>To run your account, confirm payments, issue receipts, prevent fraud and double payments, and show school administrators counts such as how many students paid for a course. We also count in-platform CSV exports and PWA installations by broad device category (mobile, desktop or tablet). A random per-install identifier is used to avoid counting the same PWA installation more than once. Native app-store installs require separate store reporting.</p>
    <h2>Who sees it</h2>
    <p>The person you pay sees your name, the item and the amount. Our administrators can see payment records. Our service providers (Firebase, Supabase, Paystack, OPay and Flutterwave) process data for us. Course-rep invitation drafts are prepared on the lecturer’s device and sent through their chosen email provider when they press Send. We do not sell your data.</p>
    <h2>Your rights</h2>
    <p>You can ask to see, correct or delete your data by writing to <Mail />. We may have to keep payment records for as long as the law requires.</p>
  </>) },
  terms: { title: 'Terms of use', body: (<>
    <p>By using Swint' you agree to these terms.</p>
    <h2>Accounts</h2>
    <p>Give true information and keep your login private. Lecturer accounts are checked before they can collect money. You are responsible for what happens on your account.</p>
    <h2>Payments</h2>
    <p>Swint' connects you with Paystack, OPay and Flutterwave. A payment counts as paid only when the payment provider confirms it. A Swint' fee may apply and is shown before you pay. The money is for the person collecting it, not for Swint'.</p>
    <h3>Payment confirmation and settlement timing</h3>
    <p>Payment confirmation and a payout to a collector's bank account are separate steps. A payment may be made or confirmed outside normal banking hours, while the provider's payout or the receiving bank's processing can take longer. Weekend and public holidays are not necessarily business days: a payment made after a Friday cutoff may not reach the collector until the next business day, often Monday or later. This does not by itself mean the payer's transaction failed.</p>
    <p>For local Paystack and Flutterwave subaccount payments, Swint may show an estimated next-Nigerian-business-day settlement date (T+1); this is an estimate, not a guarantee. Flutterwave's published Nigeria schedule lists local payments as next-business-day settlement and international payments as five business days. Actual schedules depend on the collector's provider account, payment method, cutoffs, checks, banks and holidays; the provider dashboard shows the authoritative due date and status. OPay's public integration documentation explains payment-status checks and notifications, but does not state one universal payout timeline; OPay collections in Swint are paid out to collectors separately.</p>
    <p>For current details, check <a href="https://paystack.com/docs/payments/settlements/" target="_blank" rel="noreferrer">Paystack's settlement documentation</a>, <a href="https://flutterwave.com/ng/support/payments/settlement-schedule" target="_blank" rel="noreferrer">Flutterwave's settlement schedule</a> and <a href="https://flutterwave.com/ng/support/payments/how-to-view-your-settlement-data-and-due-date" target="_blank" rel="noreferrer">settlement due dates</a>, or <a href="https://doc.opaycheckout.com/query-payment-status.html" target="_blank" rel="noreferrer">OPay's payment-status guide</a>. Provider terms and the collector's account dashboard take precedence over general guidance here. Swint cannot guarantee a bank-credit time.</p>
    <p>If checkout shows “Confirming” or “Pending,” use “Check again.” If you choose a different payment method, Swint marks the earlier open attempt as cancelled so you can continue. A provider checkout you already completed may still confirm later; if you were charged, contact support with its transaction reference.</p>
    <h2>Collecting money</h2>
    <p>Only collect money for real items and describe them honestly. Lecturers and course reps are responsible for delivering what they collect for. We may suspend accounts used for fraud or misleading collections.</p>
    <h2>Our responsibility</h2>
    <p>We work to keep Swint' available and accurate, but we cannot promise it will always be free of errors or downtime. Disputes about an item are between the payer and the collector, and we will help where we can.</p>
    <h2>Contact</h2>
    <p><Mail /></p>
  </>) },
  refunds: { title: 'Refund policy', body: (<>
    <p>Most payments on Swint' go to a lecturer or course rep, so refunds for an item are decided by the person you paid.</p>
    <h2>If you paid twice for the same item</h2>
    <p>Our system blocks double payments. If one gets through anyway, write to <Mail /> with both transaction IDs and we will refund the extra payment.</p>
    <h2>If you paid and the receipt did not appear</h2>
    <p>Wait a few minutes, then use "Check again" on the payment page. Do not pay again while the first transaction is pending. A delay in a collector's bank payout over a weekend is different from confirmation of your payment and does not, by itself, mean the payment failed. If the receipt is still missing and money left your account, write to us with your bank alert and transaction reference so we can investigate with the payment provider.</p>
    <h2>If you want your money back for an item</h2>
    <p>Ask the lecturer or course rep you paid first. Give them your transaction ID. If you cannot resolve it, write to <Mail /> and we will help.</p>
    <h2>The Swint' fee</h2>
    <p>The Swint' fee is refunded together with a payment that we refund. Gateway charges may not be refundable by the payment provider.</p>
  </>) },
  cookies: { title: 'Cookies policy', body: (<>
    <p>This policy explains how Swint' uses cookies and similar browser storage. It applies to the Swint' website and signed-in app experience.</p>
    <h2>Cookies and browser storage we use</h2>
    <p>Swint' uses essential cookies and local browser storage to keep you signed in, protect account sessions, remember interface preferences, and make the app work as a Progressive Web App. We also use storage to save recent receipts on your device when you are signed in.</p>
    <h2>Authentication and security</h2>
    <p>Firebase Authentication and Supabase may use cookies or local storage for account authentication, session recovery, security checks, and passkey-related sign-in. These technologies are necessary for the account and payment features to work.</p>
    <h2>Preferences and app behavior</h2>
    <p>We may store choices such as the selected portal tab, theme or display preference, notification settings, ambient-audio preference, and PWA installation state. These settings help the app remember how you use it.</p>
    <h2>Offline receipts</h2>
    <p>Successful receipts viewed while signed in can be saved in this browser for offline viewing. They are tied to the Firebase account that viewed them and are removed when browser site data is cleared. The live payment status and QR verification still require an internet connection.</p>
    <h2>Analytics and third parties</h2>
    <p>Firebase, Supabase, Paystack, OPay and Flutterwave may set or read their own cookies or storage where needed for authentication, hosting, security, payment processing or fraud prevention. We do not use advertising cookies.</p>
    <h2>Managing cookies and storage</h2>
    <p>You can block or delete cookies and browser storage through your browser settings. Blocking essential storage may prevent sign-in, account security, payment status checks, or offline receipt access. Clearing site data will also remove saved preferences and offline receipts.</p>
    <h2>Updates and contact</h2>
    <p>We may update this policy when our app or service providers change. For questions, contact <Mail />.</p>
  </>) },
  help: { title: 'Help centre', body: (<>
    {[
      ['Why does my payment say "Confirming with the bank"?', 'We only show Paid after the payment provider confirms the money. This normally takes seconds. If it takes over a minute, tap Check again.'],
      ['I paid but I have no receipt.', 'Wait a few minutes and check Receipts on your dashboard. Do not pay again while the first transaction is pending. If the receipt is still missing, write to us with your bank alert and transaction reference.'],
      ['Will a weekend delay mean my payment failed?', 'Not necessarily. Payment confirmation and the collector’s payout to their bank are separate. A provider may confirm a payment while the bank payout waits for a business day. Swint may show a next-business-day estimate for Paystack and Flutterwave local subaccount settlements; actual schedules vary by provider, account, payment method, cutoff and public holidays. Check the provider dashboard for the due date.'],
      ['What is the QR code on my receipt?', 'It proves your payment to the person you paid. It changes every 30 seconds, so a screenshot will not work.'],
      ['How do I see items to pay?', 'Open My courses and join the courses you take. Items for those courses then appear under To pay.'],
      ['How do I become a lecturer on Swint\'?', 'Choose Lecturer when you set up your account. An administrator will check and approve you.'],
      ['How do I become a course rep?', 'Your lecturer sends an invitation to your existing verified student email. Open it while signed in to that account and accept. You keep your student account.'],
      ['Can I change my institution or department?', 'Students can update their institution or department up to three times. Institution changes are not available while you are an active course rep. Your payment history and receipts remain on your account.'],
      ['Where does my money go?', 'Paystack and Flutterwave payments are routed to the collector\'s subaccount. OPay payments reach Swint\' first and are then paid out to the collector. Provider fees and payout schedules differ; see the provider settlement links in our Terms of Use.'],
    ].map(([q, a]) => <details key={q} className="faq"><summary>{q}</summary><p>{a}</p></details>)}
    <p style={{ marginTop: '1.5rem' }}>Still stuck? Write to <Mail />.</p>
  </>) },
};

export default function Legal({ page }) {
  const p = PAGES[page];
  return (
    <div className="legal-page">
      <header className="wrap nav"><Logo /><Link to="/" className="btn btn-ghost btn-sm">Back to home</Link></header>
      <main className="wrap legal"><h1>{p.title}</h1>{p.body}</main>
      <Footer />
    </div>
  );
}
