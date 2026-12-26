type LecturerProfile = {
  role?: string | null;
  active_role?: string | null;
  lecturer_approval_status?: string | null;
};

export function hasApprovedLecturerAccess(profile: LecturerProfile): boolean {
  const activeRole = profile.active_role || profile.role;
  return activeRole === 'lecturer'
    && profile.lecturer_approval_status === 'approved';
}
