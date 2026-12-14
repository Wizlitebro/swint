import { MessageCircle } from 'lucide-react';

export default function SupportAgentButton({ onClick }) {
  return (
    <button type="button" className="support-agent-button" onClick={onClick} aria-label="Open Support">
      <MessageCircle size={23} strokeWidth={2.5} aria-hidden="true" />
      <span className="support-agent-button-label">Support</span>
    </button>
  );
}
