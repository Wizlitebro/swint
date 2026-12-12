-- ============================================================================
-- Federal Polytechnic Nekede, Imo State - Academic Directory Seed Data
-- Run this in Supabase SQL Editor AFTER migrations 001-013 have been applied.
-- ============================================================================

-- Ensure Federal Polytechnic Nekede exists as an institution
INSERT INTO schools (name, short_name, state, theme_id, primary_hex, accent_hex)
VALUES (
  'Federal Polytechnic Nekede',
  'FEDPOLY-NEK',
  'Imo State',
  'fedpoly-emerald-gold',
  '#0B4F32',
  '#D99B26'
)
ON CONFLICT (short_name) DO UPDATE SET
  name = EXCLUDED.name,
  state = EXCLUDED.state,
  theme_id = EXCLUDED.theme_id;

-- ============================================================================
-- Faculties / Schools (academic_units)
-- ============================================================================

INSERT INTO academic_units (school_id, unit_type, name)
VALUES (
  (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK'),
  'school',
  'School of Engineering Technology'
)
ON CONFLICT DO NOTHING;

INSERT INTO academic_units (school_id, unit_type, name)
VALUES (
  (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK'),
  'school',
  'School of Applied Sciences'
)
ON CONFLICT DO NOTHING;

INSERT INTO academic_units (school_id, unit_type, name)
VALUES (
  (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK'),
  'school',
  'School of Business and Management Studies'
)
ON CONFLICT DO NOTHING;

INSERT INTO academic_units (school_id, unit_type, name)
VALUES (
  (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK'),
  'school',
  'School of Environmental Studies'
)
ON CONFLICT DO NOTHING;

INSERT INTO academic_units (school_id, unit_type, name)
VALUES (
  (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK'),
  'school',
  'School of Humanities and Social Sciences'
)
ON CONFLICT DO NOTHING;

-- ============================================================================
-- Departments
-- ============================================================================

-- School of Engineering Technology departments
INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Computer Engineering'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Engineering Technology'
ON CONFLICT DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Electrical/Electronic Engineering'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Engineering Technology'
ON CONFLICT DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Mechanical Engineering'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Engineering Technology'
ON CONFLICT DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Civil Engineering'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Engineering Technology'
ON CONFLICT DO NOTHING;

-- School of Applied Sciences departments
INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Computer Science'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Applied Sciences'
ON CONFLICT DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Statistics'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Applied Sciences'
ON CONFLICT DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Science Laboratory Technology'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Applied Sciences'
ON CONFLICT DO NOTHING;

-- School of Business and Management Studies departments
INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Accountancy'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Business and Management Studies'
ON CONFLICT DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Business Administration'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Business and Management Studies'
ON CONFLICT DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Marketing'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Business and Management Studies'
ON CONFLICT DO NOTHING;

-- School of Environmental Studies departments
INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Estate Management'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Environmental Studies'
ON CONFLICT DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Urban and Regional Planning'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Environmental Studies'
ON CONFLICT DO NOTHING;

-- School of Humanities and Social Sciences departments
INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Mass Communication'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Humanities and Social Sciences'
ON CONFLICT DO NOTHING;

INSERT INTO departments (school_id, academic_unit_id, name)
SELECT s.id, u.id, 'Public Administration'
FROM schools s, academic_units u
WHERE s.short_name = 'FEDPOLY-NEK' AND u.name = 'School of Humanities and Social Sciences'
ON CONFLICT DO NOTHING;

-- ============================================================================
-- Programmes (ND and HND for each department)
-- ============================================================================

DO $$
DECLARE
  dept_id uuid;
BEGIN
  -- Computer Engineering programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Computer Engineering' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Computer Engineering') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Computer Engineering') ON CONFLICT DO NOTHING;

  -- Electrical/Electronic Engineering programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Electrical/Electronic Engineering' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Electrical/Electronic Engineering') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Electrical/Electronic Engineering') ON CONFLICT DO NOTHING;

  -- Mechanical Engineering programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Mechanical Engineering' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Mechanical Engineering') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Mechanical Engineering') ON CONFLICT DO NOTHING;

  -- Civil Engineering programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Civil Engineering' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Civil Engineering') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Civil Engineering') ON CONFLICT DO NOTHING;

  -- Computer Science programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Computer Science' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Computer Science') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Computer Science') ON CONFLICT DO NOTHING;
END $$;
  -- Statistics programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Statistics' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Statistics') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Statistics') ON CONFLICT DO NOTHING;

  -- Science Laboratory Technology programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Science Laboratory Technology' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Science Laboratory Technology') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Science Laboratory Technology') ON CONFLICT DO NOTHING;

  -- Accountancy programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Accountancy' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Accountancy') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Accountancy') ON CONFLICT DO NOTHING;

  -- Business Administration programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Business Administration' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Business Administration') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Business Administration') ON CONFLICT DO NOTHING;

  -- Marketing programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Marketing' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Marketing') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Marketing') ON CONFLICT DO NOTHING;

  -- Estate Management programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Estate Management' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Estate Management') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Estate Management') ON CONFLICT DO NOTHING;
END $$;
  -- Urban and Regional Planning programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Urban and Regional Planning' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Urban and Regional Planning') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Urban and Regional Planning') ON CONFLICT DO NOTHING;

  -- Mass Communication programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Mass Communication' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Mass Communication') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Mass Communication') ON CONFLICT DO NOTHING;

  -- Public Administration programmes
  SELECT id INTO dept_id FROM departments WHERE name = 'Public Administration' AND school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK');
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'ND Public Administration') ON CONFLICT DO NOTHING;
  INSERT INTO academic_programmes (department_id, name) VALUES (dept_id, 'HND Public Administration') ON CONFLICT DO NOTHING;
END $$;

-- ============================================================================
-- Cohorts / Levels (ND I, ND II, HND I, HND II for each programme)
-- ============================================================================

DO $$
DECLARE
  prog_id uuid;
  prog_name text;
BEGIN
  FOR prog_name IN
    SELECT name FROM academic_programmes
    WHERE department_id IN (SELECT id FROM departments WHERE school_id = (SELECT id FROM schools WHERE short_name = 'FEDPOLY-NEK'))
  LOOP
    SELECT id INTO prog_id FROM academic_programmes WHERE name = prog_name;
    
    -- ND I cohort
    INSERT INTO academic_cohorts (programme_id, name)
    VALUES (prog_id, replace(prog_name, 'ND ', 'ND I · ') || ' 2026/27')
    ON CONFLICT DO NOTHING;
    
    -- ND II cohort
    INSERT INTO academic_cohorts (programme_id, name)
    VALUES (prog_id, replace(prog_name, 'ND ', 'ND II · ') || ' 2026/27')
    ON CONFLICT DO NOTHING;
    
    -- HND I cohort
    INSERT INTO academic_cohorts (programme_id, name)
    VALUES (prog_id, replace(prog_name, 'HND ', 'HND I · ') || ' 2026/27')
    ON CONFLICT DO NOTHING;
    
    -- HND II cohort
    INSERT INTO academic_cohorts (programme_id, name)
    VALUES (prog_id, replace(prog_name, 'HND ', 'HND II · ') || ' 2026/27')
    ON CONFLICT DO NOTHING;
  END LOOP;
END $$;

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
WHERE s.short_name = 'FEDPOLY-NEK'
ORDER BY u.name, d.name, p.name, c.name;