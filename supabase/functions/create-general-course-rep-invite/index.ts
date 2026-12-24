import { db, handler, HttpError, json, requireUser } from '../_shared/util.ts';

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(handler(async (req) => {
  const actor = await requireUser(req);
  const actorRole = actor.active_role || actor.role;
  if (!['super_admin','institution_admin'].includes(actorRole)) throw new HttpError(403, 'Only administrators can invite General Course Reps.');
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const schoolId = typeof body?.school_id === 'string' ? body.school_id : '';
  const departmentId = typeof body?.department_id === 'string' ? body.department_id : '';
  const programmeId = typeof body?.programme_id === 'string' ? body.programme_id : '';
  const cohortId = typeof body?.cohort_id === 'string' ? body.cohort_id : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email.');
  if (!schoolId || !departmentId || !programmeId || !cohortId) throw new HttpError(400, 'Choose institution, department, programme and cohort.');
  if (actorRole === 'institution_admin' && schoolId !== actor.school_id) {
    throw new HttpError(403, 'You can only invite General Course Reps for your own institution.');
  }

  const { data: department, error: departmentError } = await db.from('departments').select('id,name,school_id').eq('id', departmentId).eq('school_id', schoolId).maybeSingle();
  if (departmentError) throw departmentError;
  if (!department) throw new HttpError(400, 'Department is not in that institution.');
  const { data: programme } = await db.from('academic_programmes').select('id,name').eq('id', programmeId).eq('department_id', departmentId).maybeSingle();
  if (!programme) throw new HttpError(400, 'Programme is not in that department.');
  const { data: cohort } = await db.from('academic_cohorts').select('id,name').eq('id', cohortId).eq('programme_id', programmeId).maybeSingle();
  if (!cohort) throw new HttpError(400, 'Cohort is not in that programme.');

  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = [...bytes].map((byte) => byte.toString(16).padStart(2,'0')).join('');
  const expiresAt = new Date(Date.now()+7*24*60*60*1000).toISOString();
  const { error: insertError } = await db.from('general_course_rep_invitations').insert({
    email, school_id: schoolId, department_id: departmentId, programme_id: programmeId, cohort_id: cohortId,
    token_hash: await hashToken(token), invited_by: actor.id, expires_at: expiresAt,
  });
  if (insertError) throw new HttpError(500, `Could not create invitation: ${insertError.message}`);
  return json({ email, token, expires_at: expiresAt, department: department.name, programme: programme.name, cohort: cohort.name });
}));
