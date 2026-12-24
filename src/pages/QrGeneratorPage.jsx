import { Link } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import SuperAdminQrGenerator from '../components/SuperAdminQrGenerator.jsx';

export default function QrGeneratorPage() {
  return (
    <main className="qr-generator-public-page">
      <header className="qr-generator-public-header">
        <Logo />
        <Link to="/" className="btn btn-ghost btn-sm">Back to home</Link>
      </header>
      <SuperAdminQrGenerator showAdminLabel={false} />
    </main>
  );
}
