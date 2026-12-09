import { jwtVerify } from 'npm:jose@5';
import { cors, db, json, secretKey } from '../_shared/util.ts';

// Public: whoever scans the QR sees whether this receipt is real right now.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { token } = await req.json();
    const { payload } = await jwtVerify(token, secretKey(), { audience: 'swint-qr' });
    const { data: p } = await db.from('payments')
      .select('tx_code,status,total_kobo,paid_at,payer_name,item:items(title,payee_name,institution:schools(short_name,name,theme_id,primary_hex,accent_hex),programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name))')
      .eq('id', payload.pid as string).maybeSingle();
    if (!p || p.status !== 'success') return json({ valid: false, reason: 'No paid receipt matches this code.' });
    return json({ valid: true, receipt: p });
  } catch {
    return json({ valid: false, reason: 'This code has expired or is not real. Ask the student to show their screen again.' });
  }
});
