import { db, handler, HttpError, json, requireUser } from '../_shared/util.ts';

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to accept an invitation.');
  const me = await requireUser(req);
  if (me.role !== 'student') throw new HttpError(403, 'Only a student can accept a course-rep invitation.');

  const body = await req.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token : '';
  if (!/^[a-f0-9]{64}$/.test(token)) throw new HttpError(400, 'This invitation link is invalid.');

  const { data, error } = await db.rpc('accept_course_rep_invitation', {
    p_token_hash: await hashToken(token),
    p_student_id: me.id,
  });
  if (error) {
    if (error.code === 'P0001') throw new HttpError(400, error.message);
    console.error('Could not accept course-rep invitation:', error.code);
    throw new HttpError(500, 'Could not accept this invitation. Try again.');
  }
  const acceptedCourse = Array.isArray(data) ? data[0] : null;
  if (!acceptedCourse) throw new HttpError(500, 'The invitation was accepted but course details could not be loaded.');
  return json({ course: { code: acceptedCourse.course_code, title: acceptedCourse.course_title } });
}));
