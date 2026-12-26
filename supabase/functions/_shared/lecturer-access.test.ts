import { hasApprovedLecturerAccess } from './lecturer-access.ts';

Deno.test('allows an approved lecturer using the active lecturer role', () => {
  if (!hasApprovedLecturerAccess({
    role: 'student',
    active_role: 'lecturer',
    lecturer_approval_status: 'approved',
  })) {
    throw new Error('Expected the active approved lecturer role to be authorized.');
  }
});

Deno.test('uses the primary lecturer role when no active role is set', () => {
  if (!hasApprovedLecturerAccess({
    role: 'lecturer',
    lecturer_approval_status: 'approved',
  })) {
    throw new Error('Expected a legacy approved lecturer profile to be authorized.');
  }
});

Deno.test('rejects unapproved lecturers and non-lecturer active roles', () => {
  for (const profile of [
    { role: 'student', active_role: 'lecturer', lecturer_approval_status: 'pending' },
    { role: 'lecturer', active_role: 'lecturer', lecturer_approval_status: 'revoked' },
    { role: 'lecturer', active_role: 'super_admin', lecturer_approval_status: 'approved' },
  ]) {
    if (hasApprovedLecturerAccess(profile)) {
      throw new Error('Expected an unapproved or inactive lecturer role to be denied.');
    }
  }
});
