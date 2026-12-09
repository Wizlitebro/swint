import { Link } from 'react-router-dom';
export default function Logo({ light }) {
  return (
    <Link to="/" className={'logo' + (light ? ' logo-light' : '')} aria-label="Swint' home">
      Swint<span>'</span>
    </Link>
  );
}
