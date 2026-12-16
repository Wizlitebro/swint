-- ============================================================================
-- Federal Polytechnic, Nekede, Imo State - Academic Directory Seed Data
-- Run this in Supabase SQL Editor AFTER migrations 001-015 have been applied.
-- ============================================================================

-- Ensure Federal Polytechnic, Nekede exists as an institution without duplicating existing row
INSERT INTO schools (name, short_name, state, theme_id, primary_hex, accent_hex)
VALUES (
  'Federal Polytechnic, Nekede',
  'FEDPOLYNEK',
  'Imo',
  'fedpoly-emerald-gold',
  NULL,
  NULL
)
ON CONFLICT (name) DO UPDATE SET
  short_name = EXCLUDED.short_name,
  state = EXCLUDED.state,
  theme_id = EXCLUDED.theme_id,
  primary_hex = EXCLUDED.primary_hex,
  accent_hex = EXCLUDED.accent_hex;

-- ============================================================================
-- Faculties / Schools (academic_units)
-- ============================================================================

INSERT INTO academic_units (school_id, unit_type, name)
SELECT id, 'school', 'School of Engineering Technology'
FROM schools
WHERE name = 'Federal Polytechnic, Nekede'
ON CONFLICT (school_id, unit_type, name) DO NOTHING;

INSERT INTO academic_units (school_id, unit_type, name)
SELECT id, 'school', 'School of Applied Sciences'
FROM schools
WHERE name = 'Federal Polytechnic, Nekede'
ON CONFLICT (school_id, unit_type, name) DO NOTHING;

INSERT INTO academic_units (school_id, unit_type, name)
SELECT id, 'school', 'Information and Communication Technology'
FROM schools
WHERE name = 'Federal Polytechnic, Nekede'
ON CONFLICT (school_id, unit_type, name) DO NOTHING;

INSERT INTO academic_units (school_id, unit_type, name)
SELECT id, 'school', 'School of Business and Management Studies'
FROM schools
WHERE name = 'Federal Polytechnic, Nekede'
ON CONFLICT (school_id, unit_type, name) DO NOTHING;

INSERT INTO academic_units (school_id, unit_type, name)
SELECT id, 'school', 'School of Environmental Studies'
FROM schools
WHERE name = 'Federal Polytechnic, Nekede'
ON CONFLICT (school_id, unit_type, name) DO NOTHING;

INSERT INTO academic_units (school_id, unit_type, name)
SELECT id, 'school', 'School of Humanities and Social Sciences'
FROM schools
WHERE name = 'Federal Polytechnic, Nekede'
ON CONFLICT (school_id, unit_type, name) DO NOTHING;

-- ============================================================================
-- Departments
-- ============================================================================

UPDATE departments d
SET name = 'Computer Science'
FROM academic_units u
JOIN schools s ON s.id = u.school_id
WHERE d.academic_unit_id = u.id
  AND s.name = 'Federal Polytechnic, Nekede'
  AND u.name = 'Information and Communication Technology'
  AND lower(btrim(d.name)) = 'computer science'
  AND NOT EXISTS (
    SELECT 1
    FROM departments canonical
    WHERE canonical.academic_unit_id = u.id
      AND canonical.name = 'Computer Science'
  );

-- School of Engineering Technology departments
INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Computer Engineering'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Engineering Technology'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Electrical/Electronic Engineering'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Engineering Technology'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Mechanical Engineering'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Engineering Technology'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Civil Engineering'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Engineering Technology'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

-- School of Applied Sciences departments
INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Statistics'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Applied Sciences'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Science Laboratory Technology'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Applied Sciences'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

-- Information and Communication Technology departments
INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Computer Science'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'Information and Communication Technology'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

-- School of Business and Management Studies departments
INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Accountancy'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Business and Management Studies'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Business Administration'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Business and Management Studies'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Marketing'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Business and Management Studies'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

-- School of Environmental Studies departments
INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Estate Management'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Environmental Studies'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Urban and Regional Planning'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Environmental Studies'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

-- School of Humanities and Social Sciences departments
INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Mass Communication'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Humanities and Social Sciences'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Public Administration'
FROM schools s
JOIN academic_units u ON u.school_id = s.id AND u.unit_type = 'school'
WHERE s.name = 'Federal Polytechnic, Nekede' AND u.name = 'School of Humanities and Social Sciences'
ON CONFLICT (academic_unit_id, name) DO NOTHING;

-- ============================================================================
-- Programmes (ND and HND for each department)
-- ============================================================================

DO $$
DECLARE
  v_school_id uuid;
  dept_id uuid;
  entry record;
BEGIN
  SELECT id INTO STRICT v_school_id
  FROM schools
  WHERE name = 'Federal Polytechnic, Nekede';

  FOR entry IN
    SELECT * FROM (VALUES
      ('School of Engineering Technology', 'Computer Engineering'),
      ('School of Engineering Technology', 'Electrical/Electronic Engineering'),
      ('School of Engineering Technology', 'Mechanical Engineering'),
      ('School of Engineering Technology', 'Civil Engineering'),
      ('Information and Communication Technology', 'Computer Science'),
      ('School of Applied Sciences', 'Statistics'),
      ('School of Applied Sciences', 'Science Laboratory Technology'),
      ('School of Business and Management Studies', 'Accountancy'),
      ('School of Business and Management Studies', 'Business Administration'),
      ('School of Business and Management Studies', 'Marketing'),
      ('School of Environmental Studies', 'Estate Management'),
      ('School of Environmental Studies', 'Urban and Regional Planning'),
      ('School of Humanities and Social Sciences', 'Mass Communication'),
      ('School of Humanities and Social Sciences', 'Public Administration')
    ) AS t(unit_name, dept_name)
  LOOP
    SELECT d.id INTO STRICT dept_id
    FROM departments d
    JOIN academic_units u ON u.id = d.academic_unit_id
    WHERE d.school_id = v_school_id
      AND u.school_id = v_school_id
      AND u.unit_type = 'school'
      AND u.name = entry.unit_name
      AND d.name = entry.dept_name;

    INSERT INTO academic_programmes (department_id, name)
    VALUES
      (dept_id, 'ND ' || entry.dept_name),
      (dept_id, 'HND ' || entry.dept_name)
    ON CONFLICT (department_id, name) DO NOTHING;
  END LOOP;
END $$;

-- ============================================================================
-- Cohorts / Levels (ND I & ND II for ND programmes; HND I & HND II for HND programmes)
-- ============================================================================

DO $$
DECLARE
  v_school_id uuid;
  prog record;
BEGIN
  SELECT id INTO STRICT v_school_id
  FROM schools
  WHERE name = 'Federal Polytechnic, Nekede';

  FOR prog IN
    SELECT p.id, p.name
    FROM academic_programmes p
    JOIN departments d ON d.id = p.department_id
    JOIN academic_units u ON u.id = d.academic_unit_id
    WHERE d.school_id = v_school_id
      AND u.school_id = v_school_id
      AND u.unit_type = 'school'
      AND u.name IN (
        'School of Engineering Technology',
        'School of Applied Sciences',
        'Information and Communication Technology',
        'School of Business and Management Studies',
        'School of Environmental Studies',
        'School of Humanities and Social Sciences'
      )
      AND p.name IN ('ND ' || d.name, 'HND ' || d.name)
  LOOP
    IF prog.name LIKE 'ND %' THEN
      INSERT INTO academic_cohorts (programme_id, name)
      VALUES
        (prog.id, 'ND I · ' || substr(prog.name, 4) || ' 2026/27'),
        (prog.id, 'ND II · ' || substr(prog.name, 4) || ' 2026/27')
      ON CONFLICT (programme_id, name) DO NOTHING;
    ELSIF prog.name LIKE 'HND %' THEN
      INSERT INTO academic_cohorts (programme_id, name)
      VALUES
        (prog.id, 'HND I · ' || substr(prog.name, 5) || ' 2026/27'),
        (prog.id, 'HND II · ' || substr(prog.name, 5) || ' 2026/27')
      ON CONFLICT (programme_id, name) DO NOTHING;
    END IF;
  END LOOP;
END $$;

UPDATE academic_cohorts c
SET active = false
FROM academic_programmes p
JOIN departments d ON d.id = p.department_id
JOIN academic_units u ON u.id = d.academic_unit_id
JOIN schools s ON s.id = d.school_id
WHERE c.programme_id = p.id
  AND s.name = 'Federal Polytechnic, Nekede'
  AND u.name = 'School of Applied Sciences'
  AND lower(btrim(d.name)) = 'computer science';

UPDATE academic_programmes p
SET active = false
FROM departments d
JOIN academic_units u ON u.id = d.academic_unit_id
JOIN schools s ON s.id = d.school_id
WHERE p.department_id = d.id
  AND s.name = 'Federal Polytechnic, Nekede'
  AND u.name = 'School of Applied Sciences'
  AND lower(btrim(d.name)) = 'computer science';

UPDATE departments d
SET active = false
FROM academic_units u
JOIN schools s ON s.id = u.school_id
WHERE d.academic_unit_id = u.id
  AND s.name = 'Federal Polytechnic, Nekede'
  AND u.name = 'School of Applied Sciences'
  AND lower(btrim(d.name)) = 'computer science';

-- ============================================================================
-- Verification query
-- ============================================================================
SELECT
  s.name AS institution,
  u.name AS faculty_school,
  d.name AS department,
  p.name AS programme,
  c.name AS cohort
FROM academic_cohorts c
JOIN academic_programmes p ON c.programme_id = p.id
JOIN departments d ON p.department_id = d.id
JOIN academic_units u ON d.academic_unit_id = u.id
JOIN schools s ON u.school_id = s.id
WHERE s.name = 'Federal Polytechnic, Nekede'
ORDER BY u.name, d.name, p.name, c.name;