const PROVIDERS = {
  paystack: { label: 'Paystack', src: '/bank-logos/paystack.svg' },
  opay: { label: 'OPay', src: '/bank-logos/opay.svg' },
  flutterwave: { label: 'Flutterwave', src: '/bank-logos/flutterwave-ribbon.png' },
};

export default function PaymentProviderLogo({ provider, className = '' }) {
  const details = PROVIDERS[String(provider || '').toLowerCase()];
  if (!details) return <span>{provider || 'Unknown'}</span>;
  if (String(provider || '').toLowerCase() === 'flutterwave') {
    return (
      <span className={`payment-provider-ribbon${className ? ` ${className}` : ''}`} aria-label="Flutterwave">
        <img src={details.src} alt="" aria-hidden="true" />
        <b>Flutterwave</b>
      </span>
    );
  }
  if (!details.src) return <span className={`payment-provider-wordmark${className ? ` ${className}` : ''}`}>{details.label}</span>;
  return <img className={`payment-provider-logo${className ? ` ${className}` : ''}`} src={details.src} alt={details.label} />;
}
