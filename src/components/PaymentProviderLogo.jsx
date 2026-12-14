const PROVIDERS = {
  paystack: { label: 'Paystack', src: '/bank-logos/paystack.svg' },
  opay: { label: 'OPay', src: '/bank-logos/opay.svg' },
};

export default function PaymentProviderLogo({ provider, className = '' }) {
  const details = PROVIDERS[String(provider || '').toLowerCase()];
  if (!details) return <span>{provider || 'Unknown'}</span>;
  return <img className={`payment-provider-logo${className ? ` ${className}` : ''}`} src={details.src} alt={details.label} />;
}
