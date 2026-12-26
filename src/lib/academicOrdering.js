const ROMAN_LEVELS = { I: 1, II: 2, III: 3, IV: 4, V: 5 };
export const STANDARD_UNIVERSITY_LEVELS = ['100 Level', '200 Level', '300 Level', '400 Level', '500 Level'];
export const STANDARD_POLYTECHNIC_COHORTS = ['ND I', 'ND II', 'HND I', 'HND II'];

function academicLevel(name) {
  const universityMatch = name.match(/^\s*(?:level\s*)?([1-5]00)(?:\s+level)?\b/i);
  if (universityMatch) return { programme: 2, level: Number(universityMatch[1]) };
  const match = name.match(/^\s*(HND|ND)\s*[-.]?\s*(IV|III|II|I|V|\d+)\b/i);
  if (!match) return null;
  const level = /^\d+$/.test(match[2]) ? Number(match[2]) : ROMAN_LEVELS[match[2].toUpperCase()];
  return { programme: match[1].toUpperCase() === 'ND' ? 0 : 1, level };
}

export function sortAcademicProgression(rows) {
  return [...rows].sort((first, second) => {
    const firstLevel = academicLevel(first.name);
    const secondLevel = academicLevel(second.name);
    if (firstLevel && secondLevel) {
      const progression = firstLevel.programme - secondLevel.programme || firstLevel.level - secondLevel.level;
      if (progression) return progression;
    }
    if (firstLevel) return -1;
    if (secondLevel) return 1;
    return first.name.localeCompare(second.name, undefined, { numeric: true, sensitivity: 'base' });
  });
}
