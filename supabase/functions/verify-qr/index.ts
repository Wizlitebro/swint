import { errors as joseErrors, jwtVerify, type JWTPayload } from 'npm:jose@5';
import { cors, db, json, secretKey } from '../_shared/util.ts';

// Public: whoever scans the QR sees whether this receipt is real right now.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  let token: unknown;
  try {
    ({ token } = await req.json());
  } catch {
    return json({ valid: false, reason: 'The QR code could not be read. Ask the student to reopen their receipt.' }, 400);
  }
  if (typeof token !== 'string' || token.length > 2048) {
    return json({ valid: false, reason: 'This QR code is invalid. Ask the student to reopen their receipt.' }, 400);
  }

  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, secretKey(), {
      audience: 'swint-qr',
      clockTolerance: 60,
      maxTokenAge: '100s',
    }));
  } catch (error) {
    if (error instanceof joseErrors.JWTExpired) {
      return json({ valid: false, reason: 'This QR code has expired. Ask the student to refresh their receipt.' });
    }
    if (error instanceof joseErrors.JOSEError) {
      return json({ valid: false, reason: 'This QR code is invalid. Ask the student to reopen their receipt.' });
    }
    console.error('QR token verification failed:', error instanceof Error ? error.message : 'Unknown verification error');
    return json({ valid: false, reason: "Swint couldn't verify this QR code right now. Try again when the connection is available." }, 503);
  }

  if (typeof payload.pid !== 'string' || !payload.pid) {
    return json({ valid: false, reason: 'This QR code is invalid. Ask the student to reopen their receipt.' });
  }

  const { data: p, error } = await db.from('payments')
    .select('tx_code,provider,status,total_kobo,paid_at,payer_name,item:items(title,payee_name,institution:schools(short_name,name,theme_id,primary_hex,accent_hex),programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name))')
    .eq('id', payload.pid).maybeSingle();
  if (error) {
    console.error('Could not load the payment for QR verification:', error.code);
    return json({ valid: false, reason: "Swint couldn't check this payment right now. Try scanning again shortly." }, 503);
  }
  if (!p || p.status !== 'success') return json({ valid: false, reason: 'No paid receipt matches this code.' });
  return json({ valid: true, receipt: p });
});
