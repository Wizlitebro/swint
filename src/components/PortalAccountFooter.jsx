import { LogOut, UserRound } from 'lucide-react';

export default function PortalAccountFooter({ onMyAccount, onLogout, showMyAccount = true, myAccountActive = false }) {
  return (
    <footer className="portal-account-footer">
      {showMyAccount && (
        <button
          className={`portal-account-footer-action${myAccountActive ? ' is-active' : ''}`}
          type="button"
          aria-current={myAccountActive ? 'page' : undefined}
          onClick={onMyAccount}
        >
          <UserRound size={17} aria-hidden="true" />My Account
        </button>
      )}
      <button className="portal-account-footer-action" type="button" onClick={onLogout}>
        <LogOut size={17} aria-hidden="true" />Logout
      </button>
    </footer>
  );
}
