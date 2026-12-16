export function isFederalPolytechnicNekede(school) {
  const schoolName = `${school?.short_name || ''} ${school?.name || ''}`.toUpperCase();
  return schoolName.includes('FEDPOLYNEK')
    || schoolName.includes('FEDERAL POLYTECHNIC, NEKEDE')
    || schoolName.includes('FEDERAL POLYTECHNIC NEKEDE');
}
