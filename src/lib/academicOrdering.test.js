import test from 'node:test';
import assert from 'node:assert/strict';
import { sortAcademicProgression } from './academicOrdering.js';

test('university levels sort numerically regardless of input order', () => {
  const rows = ['500 Level', '300 Level', '100 Level', '400 Level', '200 Level']
    .map((name) => ({ name }));
  assert.deepEqual(
    sortAcademicProgression(rows).map((row) => row.name),
    ['100 Level', '200 Level', '300 Level', '400 Level', '500 Level'],
  );
});

test('level-first and year-suffixed university cohorts follow the same progression', () => {
  const rows = ['Level 300', '100 Level · 2026/27', '200 Level']
    .map((name) => ({ name }));
  assert.deepEqual(
    sortAcademicProgression(rows).map((row) => row.name),
    ['100 Level · 2026/27', '200 Level', 'Level 300'],
  );
});

test('polytechnic ND/HND progression remains unchanged', () => {
  const rows = ['HND II', 'ND II', 'HND I', 'ND I'].map((name) => ({ name }));
  assert.deepEqual(
    sortAcademicProgression(rows).map((row) => row.name),
    ['ND I', 'ND II', 'HND I', 'HND II'],
  );
});
