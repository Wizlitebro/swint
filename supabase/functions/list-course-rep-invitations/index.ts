import { db, handler, HttpError, json, requireUser } from '../_shared/util.ts';
import { hasApprovedLecturerAccess } from '../_shared/lecturer-access.ts';

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to list course-rep invitations.');
  const me = await requireUser(req);
  if (!hasApprovedLecturerAccess(me)) {
    throw new HttpError(403, 'Only approved lecturers can view course-rep invitations.');
  }

  const { data, error } = await db.from('course_rep_invitations')
    .select('course_id,student_id,email,expires_at')
    .eq('invited_by', me.id)
    .is('accepted_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Could not load pending course-rep invitations:', error.code);
    throw new HttpError(500, 'Could not load pending course-rep invitations. Try again.');
  }

  const namesByStudentId = new Map<string, string>();
  const studentIds = [...new Set((data || []).map((invitation) => invitation.student_id))];
  if (studentIds.length > 0) {
    const { data: students, error: studentsError } = await db.from('profiles')
      .select('id,full_name')
      .in('id', studentIds);
    if (studentsError) {
      console.error('Could not load invited student names:', studentsError.code);
      throw new HttpError(500, 'Could not load invited student names. Try again.');
    }
    for (const student of students || []) namesByStudentId.set(student.id, student.full_name);
  }

  return json({
    invitations: (data || []).map((invitation) => ({
      course_id: invitation.course_id,
      email: invitation.email,
      expires_at: invitation.expires_at,
      name: namesByStudentId.get(invitation.student_id) || invitation.email,
    })),
  });
}));
