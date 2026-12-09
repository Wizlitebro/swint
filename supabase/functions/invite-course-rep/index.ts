import { db, env, handler, HttpError, json, requireUser } from '../_shared/util.ts';

function randomToken() {
  return [...crypto.getRandomValues(new Uint8Array(32))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!);
}

async function expireInvitation(id: string) {
  const { error } = await db.from('course_rep_invitations')
    .update({ expires_at: new Date().toISOString() })
    .eq('id', id);
  if (error) console.error('Could not expire unsent course-rep invitation:', error.code);
}

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to send an invitation.');
  const me = await requireUser(req);
  if (me.role !== 'lecturer' || !me.approved) throw new HttpError(403, 'Only approved lecturers can invite course reps.');

  const body = await req.json().catch(() => null);
  const courseId = typeof body?.courseId === 'string' ? body.courseId : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!courseId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new HttpError(400, 'Enter a valid student email and select a course.');
  }

  const resendKey = env('RESEND_API_KEY');
  const sender = env('RESEND_FROM');
  const appUrl = env('INVITE_APP_URL').replace(/\/+$/, '');
  if (!resendKey || !sender || !appUrl) {
    throw new HttpError(503, 'Course-rep email is not configured. Set RESEND_API_KEY, RESEND_FROM, and INVITE_APP_URL.');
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
  const { data: invitation, error: insertError } = await db.from('course_rep_invitations')
    .insert({
      course_id: course.id,
      student_id: student.id,
      invited_by: me.id,
      email,
      token_hash: tokenHash,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    })
    .select('id')
    .single();
  if (insertError) {
    console.error('Could not create course-rep invitation:', insertError.code);
    throw new HttpError(500, 'Could not create the invitation. Try again.');
  }

  const link = `${appUrl}/accept-course-rep?token=${token}`;
  const courseName = `${course.code} · ${course.title}`;
  const recipientName = escapeHtml(student.full_name);
  const lecturerName = escapeHtml(me.full_name);
  const escapedCourseName = escapeHtml(courseName);
  const escapedLink = escapeHtml(link);
  let response: Response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: sender,
        to: [email],
        subject: `Course rep invitation: ${course.code}`,
        text: `Hi ${student.full_name}, ${me.full_name} invited you to become course rep for ${courseName}. Accept using this verified student account: ${link}\n\nThis link expires in 7 days.`,
        html: `<p>Hi ${recipientName},</p><p>${lecturerName} invited you to become course rep for <strong>${escapedCourseName}</strong>.</p><p><a href="${escapedLink}">Review and accept the invitation</a></p><p>This link expires in 7 days and can only be accepted by the verified student account it was sent to.</p>`,
      }),
    });
  } catch (error) {
    console.error('Resend request failed:', error);
    await expireInvitation(invitation.id);
    throw new HttpError(502, 'We could not send the invitation email. Check your Resend setup and try again.');
  }

  if (!response.ok) {
    console.error('Resend rejected course-rep invitation:', response.status);
    await expireInvitation(invitation.id);
    throw new HttpError(502, 'We could not send the invitation email. Check your Resend setup and try again.');
  }

  return json({ message: 'Invitation email sent.' });
}));
