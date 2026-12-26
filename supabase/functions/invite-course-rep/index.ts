import { db, env, handler, HttpError, json, requireUser } from '../_shared/util.ts';
import { hasApprovedLecturerAccess } from '../_shared/lecturer-access.ts';

function randomToken() {
  return [...crypto.getRandomValues(new Uint8Array(32))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function emailLine(value: string) {
  return value.replace(/[\r\n\t]+/g, ' ').trim();
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to prepare an invitation.');
  const me = await requireUser(req);
  if (!hasApprovedLecturerAccess(me)) throw new HttpError(403, 'Only approved lecturers can invite course reps.');

  const payload = await req.json().catch(() => null);
  const courseId = typeof payload?.courseId === 'string' ? payload.courseId : '';
  const email = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!courseId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new HttpError(400, 'Enter a valid student email and select a course.');
  }

  const appUrl = (env('INVITE_APP_URL') || 'https://swint-2027.web.app').trim().replace(/\/+$/, '');
  let invitationUrl: URL;
  try {
    invitationUrl = new URL('/accept-course-rep', appUrl);
  } catch {
    throw new HttpError(500, 'The course-rep invitation URL is not configured correctly.');
  }
  if (invitationUrl.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(invitationUrl.hostname)) {
    throw new HttpError(500, 'The course-rep invitation URL must use HTTPS.');
  }

  const { data: course, error: courseError } = await db.from('courses')
    .select('id,code,title,school_id,lecturer_id,programme_id,cohort_id')
    .eq('id', courseId)
    .eq('lecturer_id', me.id)
    .eq('school_id', me.school_id)
    .maybeSingle();
  if (courseError) {
    console.error('Could not load course for rep invitation:', courseError.code);
    throw new HttpError(500, 'Could not verify that course. Try again.');
  }
  if (!course) throw new HttpError(404, 'That is not one of your courses.');

  const { data: student, error: studentError } = await db.from('profiles')
    .select('id,email,full_name,programme_id,cohort_id')
    .eq('email', email)
    .eq('role', 'student')
    .eq('school_id', course.school_id)
    .maybeSingle();
  if (studentError) {
    console.error('Could not look up invited student:', studentError.code);
    throw new HttpError(500, 'Could not verify that student account. Try again.');
  }
  if (!student) throw new HttpError(404, 'No verified student account at your school uses that email.');
  if (!course.programme_id || !course.cohort_id
    || student.programme_id !== course.programme_id
    || student.cohort_id !== course.cohort_id) {
    throw new HttpError(409, 'Course reps must be students in the course programme and class/cohort.');
  }

  const { data: currentRep, error: repError } = await db.from('course_reps')
    .select('student_id')
    .eq('course_id', course.id)
    .maybeSingle();
  if (repError) {
    console.error('Could not check current course rep:', repError.code);
    throw new HttpError(500, 'Could not check the current course rep. Try again.');
  }
  if (currentRep?.student_id === student.id) throw new HttpError(409, 'That student is already the course rep.');

  const now = new Date().toISOString();
  const { error: invalidateError } = await db.from('course_rep_invitations')
    .update({ expires_at: now })
    .eq('course_id', course.id)
    .is('accepted_at', null)
    .gt('expires_at', now);
  if (invalidateError) {
    console.error('Could not replace pending course-rep invitation:', invalidateError.code);
    throw new HttpError(500, 'Could not update the pending invitation. Try again.');
  }

  const token = randomToken();
  const tokenHash = await hashToken(token);
  const { error: insertError } = await db.from('course_rep_invitations')
    .insert({
      course_id: course.id,
      student_id: student.id,
      invited_by: me.id,
      email,
      token_hash: tokenHash,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
  if (insertError) {
    console.error('Could not create course-rep invitation:', insertError.code);
    throw new HttpError(500, 'Could not create the invitation. Try again.');
  }

  invitationUrl.searchParams.set('token', token);
  const courseName = `${emailLine(course.code)} · ${emailLine(course.title)}`;
  const subject = `Course rep invitation: ${emailLine(course.code)}`;
  const body = [
    `Hi ${emailLine(student.full_name)},`,
    '',
    `${emailLine(me.full_name)} invited you to become course rep for ${courseName}.`,
    '',
    `Review and accept the invitation using your verified student account: ${invitationUrl.href}`,
    '',
    'This invitation link expires in 7 days.',
  ].join('\n');

  return json({ email, subject, body });
}));
