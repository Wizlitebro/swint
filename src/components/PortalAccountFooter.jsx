import { LogOut, UserRound } from 'lucide-react';

export default function PortalAccountFooter({ onMyAccount, onLogout }) {
  return (
    <footer className="portal-account-footer">
      <button className="portal-account-footer-action" type="button" onClick={onMyAccount}>
        <UserRound size={17} aria-hidden="true" />My Account
      </button>
      <button className="portal-account-footer-action" type="button" onClick={onLogout}>
        <LogOut size={17} aria-hidden="true" />Logout
      </button>
    </footer>
  );
}
