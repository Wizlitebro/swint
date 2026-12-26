interface PaymentItemAudience {
  course_id: string | null;
  programme_id: string | null;
  cohort_id: string | null;
  rep_approval_status: string | null;
}

interface StudentAcademicProfile {
  programme_id: string | null;
  cohort_id: string | null;
}

export function itemMatchesStudentAudience(item: PaymentItemAudience, student: StudentAcademicProfile) {
  if (item.rep_approval_status === 'approved' && !item.course_id) return false;

  const isTargeted = Boolean(item.course_id || item.programme_id || item.cohort_id);
  if (!isTargeted) return true;

  return Boolean(
    item.programme_id
    && item.cohort_id
    && item.programme_id === student.programme_id
    && item.cohort_id === student.cohort_id,
  );
}
