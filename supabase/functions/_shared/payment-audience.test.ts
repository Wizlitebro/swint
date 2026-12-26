import { itemMatchesStudentAudience } from './payment-audience.ts';

const student = { programme_id: 'programme-a', cohort_id: 'cohort-a' };

Deno.test('direct cohort items allow only students in the selected programme and cohort', () => {
  const item = {
    course_id: null,
    programme_id: 'programme-a',
    cohort_id: 'cohort-a',
    rep_approval_status: null,
  };
  if (!itemMatchesStudentAudience(item, student)) throw new Error('Matching student was rejected.');
  if (itemMatchesStudentAudience(item, { ...student, programme_id: 'programme-b' })) {
    throw new Error('Student from a different programme was allowed.');
  }
  if (itemMatchesStudentAudience(item, { ...student, cohort_id: 'cohort-b' })) {
    throw new Error('Student from a different cohort was allowed.');
  }
});

Deno.test('course items retain cohort targeting and unscoped items remain available', () => {
  const courseItem = {
    course_id: 'course-a',
    programme_id: 'programme-a',
    cohort_id: 'cohort-a',
    rep_approval_status: null,
  };
  const unscopedItem = {
    course_id: null,
    programme_id: null,
    cohort_id: null,
    rep_approval_status: null,
  };
  if (!itemMatchesStudentAudience(courseItem, student)) throw new Error('Matching course student was rejected.');
  if (!itemMatchesStudentAudience(unscopedItem, student)) throw new Error('Unscoped item behavior changed.');
  if (itemMatchesStudentAudience({ ...courseItem, cohort_id: null }, student)) {
    throw new Error('A targeted item without a cohort was allowed.');
  }
});

Deno.test('approved course-rep dues still require a course', () => {
  const approvedItem = {
    course_id: null,
    programme_id: 'programme-a',
    cohort_id: 'cohort-a',
    rep_approval_status: 'approved',
  };
  if (itemMatchesStudentAudience(approvedItem, student)) {
    throw new Error('Approved dues without a course were allowed.');
  }
});
