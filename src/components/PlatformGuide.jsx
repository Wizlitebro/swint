import { ArrowRight } from 'lucide-react';

const ROLE_LABELS = {
  student: 'Student',
  lecturer: 'Lecturer',
  institution_admin: 'Institution Admin',
  super_admin: 'Super Admin',
};

const GUIDES = {
  student: [
    { title: 'Sign in to your Student portal', detail: 'Use your verified account to sign in, then begin at the Dashboard.', target: 'Dashboard', action: 'Open Dashboard' },
    { title: 'Find items and pay dues', detail: 'Review the course, collector, institution, amount, and any fee breakdown before confirming payment.', target: 'Items', action: 'Open Items' },
    { title: 'View receipts and QR codes', detail: 'Open Receipts to review confirmed payments and show a live QR code for verification. If checkout is still confirming, check again instead of paying twice.', target: 'Receipts', action: 'Open Receipts' },
    { title: 'Join your courses', detail: 'Join the courses that match your programme and class/cohort to see relevant items.', target: 'Courses', action: 'Open Courses' },
    { title: 'Check announcements', detail: 'Use the Alerts bell in the header to view platform announcements and account updates.', target: '__alerts__', action: 'Open Alerts' },
    { title: 'Manage your academic details and get support', detail: 'Update your academic details and matric or application number in Account. Institution changes after onboarding require a Support complaint for Super Admin review.', target: 'Support', action: 'Open Support' },
  ],
  lecturer: [
    { title: 'Confirm your institution during onboarding', detail: 'Confirm your institution, faculty or school, and department before finishing onboarding. Later institution corrections must be submitted as a Support complaint for Super Admin review.', target: 'Account', action: 'Open Account' },
    { title: 'Review collections', detail: 'Dashboard shows collection trends and activity for your items.', target: 'Dashboard', action: 'Open Dashboard' },
    { title: 'Set up courses and payment items', detail: 'Add courses for your programme and cohort, then publish payment items. Choose who pays each fee when creating an item; provider-fee amounts shown to students are estimates.', target: 'Courses', action: 'Open Courses' },
    { title: 'Check payment status and settlement', detail: 'A student receipt appears after provider confirmation. Your bank payout is a separate step and may take longer over weekends or public holidays; check the provider dashboard for its due date.', target: 'Payments', action: 'Open Payments' },
    { title: 'Verify student QR codes', detail: 'Use Verify / Scan to scan a student’s live payment QR code or paste its link.', target: 'Verify / Scan', action: 'Open Verify / Scan' },
    { title: 'Check announcements and contact support', detail: 'Open Alerts for platform updates. The floating Support button opens human support requests and this walkthrough; this portal does not have a separate Operations queue.', target: '__alerts__', action: 'Open Alerts' },
  ],
  institution_admin: [
    { title: 'Sign in and review your institution', detail: 'Overview is scoped to your institution and summarizes students, lecturers, payments, collections, and support activity.', target: 'Overview', action: 'Open Overview' },
    { title: 'Manage the academic directory', detail: 'Maintain the institution’s faculties or schools, departments, programmes, and cohorts.', target: 'Academic directory', action: 'Open Academic directory' },
    { title: 'Review lecturer approvals', detail: 'Check new lecturer requests and approve eligible accounts.', target: 'Lecturer approvals', action: 'Open Lecturer approvals' },
    { title: 'Respond to feedback and requests', detail: 'Support Inbox contains requests routed to your institution. Use the reply field to respond. Alerts are in the header; the floating Support shortcut opens the inbox and guide.', target: 'Support Inbox', action: 'Open Support Inbox' },
  ],
  super_admin: [
    { title: 'Sign in and monitor collections', detail: 'Overview includes the Collection overview chart and platform payment activity.', target: 'Overview', action: 'Open Overview' },
    { title: 'Review active users and institution usage', detail: 'Platform Analytics breaks down current platform use by institution and role.', target: 'Platform Analytics', action: 'Open Platform Analytics' },
    { title: 'Manage schools and registration themes', detail: 'Schools contains institution metrics, signup availability, and theme settings.', target: 'Schools', action: 'Open Schools' },
    { title: 'Handle alerts, Operations, and support', detail: 'Use the Alerts bell for announcements, Operations for pending work, and Support Inbox for requests. The floating Support shortcut opens the inbox and guide.', target: 'Support', action: 'Open Support Inbox' },
    { title: 'Manage platform settings', detail: 'Site settings controls shared platform preferences and public-site configuration.', target: 'Site settings', action: 'Open Site settings' },
  ],
};

export default function PlatformGuide({ role, onNavigate }) {
  const steps = GUIDES[role] || [];
  const roleLabel = ROLE_LABELS[role] || String(role).replace(/_/g, ' ');

  const goTo = (target) => {
    if (target === '__alerts__') {
      window.dispatchEvent(new Event('swint:open-alerts'));
      return;
    }
    onNavigate?.(target);
  };

  return (
    <section className="platform-guide" aria-label={`${roleLabel} platform guide`}>
      <header className="platform-guide-intro">
        <div>
          <span className="platform-guide-kicker">QUICK START</span>
          <p>Key tools and steps for your <strong>{roleLabel}</strong> workspace.</p>
        </div>
        <span className="platform-guide-count">{steps.length} steps</span>
      </header>
      <ol className="platform-guide-steps">
        {steps.map((step, index) => (
          <li key={step.title}>
            <div className="platform-guide-step-heading">
              <span className="platform-guide-step-number">Step {String(index + 1).padStart(2, '0')}</span>
              <h3>{step.title}</h3>
            </div>
            <div className="platform-guide-step-copy">
              <p>{step.detail}</p>
            </div>
            <button type="button" className="platform-guide-link" onClick={() => goTo(step.target)}>
              {step.action}<ArrowRight size={15} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
