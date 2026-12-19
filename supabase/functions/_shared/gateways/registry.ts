import * as opay from './opay.ts';
import * as paystack from './paystack.ts';
import * as flutterwave from './flutterwave.ts';
import { HttpError } from '../util.ts';

export const GATEWAYS = { opay, paystack, flutterwave } as const;
export type GatewayName = keyof typeof GATEWAYS;

export function getGateway(name: unknown) {
  const key = String(name ?? '').toLowerCase() as GatewayName;
  const gateway = GATEWAYS[key];
  if (!gateway) throw new HttpError(400, `Unsupported payment gateway: ${String(name ?? '')}`);
  return gateway;
}
