import { useEffect, useState } from 'react';
import { expectedNigeriaSettlementDate, formatNigeriaSettlementDate } from '../lib/settlementDate.js';

export default function ProviderSettlementLabel({ paidAt, provider }) {
  const [info, setInfo] = useState({ loading: true });
  const providerName = provider === 'paystack' ? 'Paystack' : 'Flutterwave';

  useEffect(() => {
    let active = true;
    if (!paidAt) {
      setInfo({});
      return () => { active = false; };
    }

    setInfo({ loading: true });
    expectedNigeriaSettlementDate(paidAt).then((date) => {
      if (active) setInfo({ date });
    }).catch(() => {
      if (active) {
        setInfo({
          error: `Could not check the public-holiday calendar. Check your ${providerName} dashboard for its latest settlement date.`,
        });
      }
    });

    return () => { active = false; };
  }, [paidAt, providerName]);

  const text = info.date
    ? `Settlement expected: ${formatNigeriaSettlementDate(info.date)}`
    : info.error || (info.loading ? 'Checking expected settlement date…' : '');

  return text ? <small className="payment-settlement" role={info.error ? 'alert' : 'status'}>{text}</small> : null;
}
