import { useCallback, useEffect, useState } from 'react';
import PillSelect from './PillSelect.jsx';
import { useAuth } from '../auth.jsx';
import { sb } from '../supabase';
import ConfirmDialog from './ConfirmDialog.jsx';
import { sortAcademicProgression, STANDARD_POLYTECHNIC_COHORTS, STANDARD_UNIVERSITY_LEVELS } from '../lib/academicOrdering.js';

export default function LecturerAcademicDirectory() {
  const { profile } = useAuth();
  const [institutionType, setInstitutionType] = useState('');
  const [units, setUnits] = useState([]);
  const [unitId, setUnitId] = useState('');
  const [departments, setDepartments] = useState([]);
  const [departmentId, setDepartmentId] = useState('');
  const [departmentalUnits, setDepartmentalUnits] = useState([]);
  const [departmentalUnitName, setDepartmentalUnitName] = useState('');
  const [programmes, setProgrammes] = useState([]);
  const [programmeId, setProgrammeId] = useState('');
  const [cohorts, setCohorts] = useState([]);
  const [unitName, setUnitName] = useState('');
  const [unitType, setUnitType] = useState('faculty');
  const [departmentName, setDepartmentName] = useState('');
  const [programmeName, setProgrammeName] = useState('');
  const [cohortName, setCohortName] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null);
  const isUniversity = institutionType === 'university';

  useEffect(() => {
    let active = true;
    setInstitutionType('');
    sb.from('schools').select('institution_type').eq('id', profile.school_id).single()
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(`Could not load institution type: ${loadError.message}`);
        else setInstitutionType(data.institution_type);
      })
      .catch((loadError) => {
        if (active) setError(`Could not load institution type: ${loadError.message}`);
      });
    return () => { active = false; };
  }, [profile.school_id]);

  const loadUnits = useCallback(async () => {
    const { data, error: loadError } = await sb.from('academic_units')
      .select('id,name,unit_type,active').eq('school_id', profile.school_id).order('name');
    if (loadError) { setError(`Could not load faculties and schools: ${loadError.message}`); return; }
    const rows = data || [];
    setUnits(rows);
    setUnitId((current) => rows.some((row) => row.id === current) ? current : rows[0]?.id || '');
  }, [profile.school_id]);

  const loadDepartments = useCallback(async () => {
    if (!unitId) { setDepartments([]); setDepartmentId(''); return; }
    const { data, error: loadError } = await sb.from('departments')
      .select('id,name,active').eq('academic_unit_id', unitId).order('name');
    if (loadError) { setError(`Could not load departments: ${loadError.message}`); return; }
    const rows = data || [];
    setDepartments(rows);
    setDepartmentId((current) => rows.some((row) => row.id === current) ? current : rows[0]?.id || '');
  }, [unitId]);

  const loadProgrammes = useCallback(async () => {
    if (!departmentId) { setProgrammes([]); setProgrammeId(''); return; }
    const { data, error: loadError } = await sb.from('academic_programmes')
      .select('id,name,active').eq('department_id', departmentId).order('name');
    if (loadError) { setError(`Could not load programmes: ${loadError.message}`); return; }
    const rows = sortAcademicProgression(data || []);
    setProgrammes(rows);
    setProgrammeId((current) => rows.some((row) => row.id === current) ? current : rows[0]?.id || '');
  }, [departmentId]);

  const loadCohorts = useCallback(async () => {
    if (!programmeId) { setCohorts([]); return; }
    const { data, error: loadError } = await sb.from('academic_cohorts')
      .select('id,name,active').eq('programme_id', programmeId).order('name');
    if (loadError) { setError(`Could not load classes or cohorts: ${loadError.message}`); return; }
    setCohorts(sortAcademicProgression(data || []));
  }, [programmeId]);

  useEffect(() => { loadUnits(); }, [loadUnits]);
  useEffect(() => { loadDepartments(); }, [loadDepartments]);

  const loadDepartmentalUnits = useCallback(async () => {
    if (!departmentId || !isUniversity) { setDepartmentalUnits([]); return; }
    const { data, error: loadError } = await sb.from('departmental_units')
      .select('id,name,active').eq('department_id', departmentId).order('name');
    if (loadError) { setError(`Could not load departmental units: ${loadError.message}`); return; }
    setDepartmentalUnits(data || []);
  }, [departmentId, isUniversity]);

  useEffect(() => { loadDepartmentalUnits(); }, [loadDepartmentalUnits]);
  useEffect(() => { loadProgrammes(); }, [loadProgrammes]);
  useEffect(() => { loadCohorts(); }, [loadCohorts]);

  const selectedUnit = units.find((row) => row.id === unitId);
  const selectedDepartment = departments.find((row) => row.id === departmentId);
  const selectedProgramme = programmes.find((row) => row.id === programmeId);

  const addEntry = async (event, table, values, clear, success, reload) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (table === 'academic_programmes' && !institutionType) {
        throw new Error('Institution type is still loading. Try again in a moment.');
      }
      if (table === 'departmental_units' && !isUniversity) {
        throw new Error('Departmental units are only available for universities.');
      }
      let inserted;
      if (table === 'academic_programmes') {
        const { data, error: insertError } = await sb.from(table).insert(values).select('id').single();
        if (insertError) throw insertError;
        inserted = data;
      } else {
        const { error: insertError } = await sb.from(table).insert(values);
        if (insertError) throw insertError;
      }
      if (table === 'academic_programmes') {
        const cohorts = isUniversity ? STANDARD_UNIVERSITY_LEVELS : STANDARD_POLYTECHNIC_COHORTS;
        const cohortType = isUniversity ? 'university levels' : 'polytechnic cohorts';
        const { error: cohortError } = await sb.from('academic_cohorts').upsert(
          cohorts.map((name) => ({ programme_id: inserted.id, name, active: true })),
          { onConflict: 'programme_id,name' },
        );
        if (cohortError) {
          await reload();
          setError(`Programme added, but standard ${cohortType} could not be created: ${cohortError.message}`);
          return;
        }
      }
      clear();
      setMessage(success);
      await reload();
    } catch (insertError) {
      setError(insertError.code === '23505'
        ? 'That entry already exists under the selected parent.'
        : `Could not add the entry: ${insertError.message}`);
    } finally {
      setBusy(false);
    }
  };

  const requestRemoveEntry = (table, row) => {
    setError('');
    setMessage('');
    setRemoveTarget({ table, row, step: 1 });
  };

  const confirmRemoveEntry = async () => {
    if (!removeTarget) return;
    if (removeTarget.step === 1) {
      setRemoveTarget({ ...removeTarget, step: 2 });
      return;
    }
    const { table, row } = removeTarget;
    const label = row.name;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const { data: result, error: removeError } = await sb.rpc('lecturer_remove_academic_entry', {
        p_table: table,
        p_entry: row.id,
      });
      if (removeError) throw removeError;
      setMessage(result === 'deactivated'
        ? `"${label}" is now inactive. Existing records are preserved.`
        : `"${label}" was permanently deleted because it was not in use.`);
      setRemoveTarget(null);
      await Promise.all([loadUnits(), loadDepartments(), loadProgrammes(), loadCohorts()]);
    } catch (removeError) {
      setError(`Could not remove "${label}": ${removeError.message}`);
      setRemoveTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const setActive = async (table, row, active, reload) => {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const { error: updateError } = await sb.from(table).update({ active }).eq('id', row.id);
      if (updateError) throw updateError;
      setMessage(`"${row.name}" is now ${active ? 'active' : 'inactive'}.`);
      await reload();
    } catch (updateError) {
      setError(`Could not update "${row.name}": ${updateError.message}`);
    } finally {
      setBusy(false);
    }
  };

  const entryActions = (table, row, reload) => (
    <span className="academic-directory-actions">
      {row.active
        ? <button className="linkbtn" type="button" disabled={busy} onClick={() => requestRemoveEntry(table, row)}>Delete</button>
        : <button className="linkbtn" type="button" disabled={busy} onClick={() => setActive(table, row, true, reload)}>Reactivate</button>}
      {!row.active && <span className="note">Inactive</span>}
    </span>
  );

  return (
    <section className="panel academic-directory">
      <h2>Institution academic directory</h2>
      <p className="note">Manage your institution’s faculties or schools, departments, programmes, and classes/cohorts. Changes are shared with students and other lecturers at this institution. Removing an entry takes two confirmation steps; linked entries are deactivated to preserve records, while unused entries are permanently deleted.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      <form className="inline-form academic-directory-form" onSubmit={(event) => addEntry(
        event,
        'academic_units',
        { school_id: profile.school_id, unit_type: unitType, name: unitName.trim() },
        () => setUnitName(''),
        'Faculty or school added.',
        loadUnits,
      )}>
        <input className="input" placeholder="Faculty or school name" value={unitName} onChange={(event) => setUnitName(event.target.value)} required />
        <PillSelect className="input" aria-label="Unit type" value={unitType} onChange={(event) => setUnitType(event.target.value)}>
          <option value="faculty">Faculty</option><option value="school">School</option>
        </PillSelect>
        <button className="btn btn-primary" disabled={busy}>Add unit</button>
      </form>
      {!units.length ? <p className="empty">No faculties or schools have been added for this institution.</p> : (
        <ul className="rows">{units.map((unit) => (
          <li key={unit.id}>
            <button className="linkbtn" type="button" onClick={() => { setUnitId(unit.id); setDepartmentId(''); setProgrammeId(''); }}>{unit.name} · {unit.unit_type === 'faculty' ? 'Faculty' : 'School'}</button>
            {entryActions('academic_units', unit, loadUnits)}
          </li>
        ))}</ul>
      )}
      {selectedUnit && <>
        <h3>{selectedUnit.name} departments</h3>
        <form className="inline-form directory-entry-form" onSubmit={(event) => addEntry(
          event,
          'departments',
          { school_id: profile.school_id, academic_unit_id: unitId, name: departmentName.trim() },
          () => setDepartmentName(''),
          'Department added.',
          loadDepartments,
        )}>
          <input className="input" placeholder="Department name" value={departmentName} onChange={(event) => setDepartmentName(event.target.value)} required />
          <button className="btn btn-primary" disabled={busy || !selectedUnit.active}>Add department</button>
        </form>
        {!selectedUnit.active && <p className="note">Reactivate this faculty or school before adding departments.</p>}
        <ul className="rows">{departments.map((department) => (
          <li key={department.id}>
            <button className="linkbtn" type="button" onClick={() => { setDepartmentId(department.id); setProgrammeId(''); }}>{department.name}</button>
            {entryActions('departments', department, loadDepartments)}
          </li>
        ))}</ul>
      </>}
      {selectedDepartment && <>
        {isUniversity && <>
          <h3>{selectedDepartment.name} departmental units</h3>
          <form className="inline-form directory-entry-form" onSubmit={(event) => addEntry(
            event,
            'departmental_units',
            { department_id: departmentId, name: departmentalUnitName.trim() },
            () => setDepartmentalUnitName(''),
            'Departmental unit added.',
            loadDepartmentalUnits,
          )}>
            <input className="input" placeholder="Departmental unit name" value={departmentalUnitName} onChange={(event) => setDepartmentalUnitName(event.target.value)} required />
            <button className="btn btn-primary" disabled={busy || !selectedDepartment.active || !selectedUnit?.active}>Add departmental unit</button>
          </form>
          <ul className="rows">{departmentalUnits.map((unit) => (
            <li key={unit.id}>
              <span>{unit.name}<small>{unit.active ? 'Active' : 'Inactive'}</small></span>
              {entryActions('departmental_units', unit, loadDepartmentalUnits)}
            </li>
          ))}</ul>
        </>}
        <h3>{selectedDepartment.name} programmes</h3>
        <form className="inline-form directory-entry-form" onSubmit={(event) => addEntry(
          event,
          'academic_programmes',
          { department_id: departmentId, name: programmeName.trim() },
          () => setProgrammeName(''),
          'Programme added.',
          loadProgrammes,
        )}>
          <input className="input" placeholder="Programme name" value={programmeName} onChange={(event) => setProgrammeName(event.target.value)} required />
          <button className="btn btn-primary" disabled={busy || !selectedDepartment.active || !selectedUnit?.active}>Add programme</button>
        </form>
        <ul className="rows">{programmes.map((programme) => (
          <li key={programme.id}>
            <button className="linkbtn" type="button" onClick={() => setProgrammeId(programme.id)}>{programme.name}</button>
            {entryActions('academic_programmes', programme, loadProgrammes)}
          </li>
        ))}</ul>
      </>}
      {selectedProgramme && <>
        <h3>{selectedProgramme.name} classes / cohorts</h3>
        <form className="inline-form directory-entry-form" onSubmit={(event) => addEntry(
          event,
          'academic_cohorts',
          { programme_id: programmeId, name: cohortName.trim() },
          () => setCohortName(''),
          'Class or cohort added.',
          loadCohorts,
        )}>
          <input className="input" placeholder={isUniversity ? 'Class / cohort, e.g. 300 Level' : 'Class / cohort, e.g. ND II'} value={cohortName} onChange={(event) => setCohortName(event.target.value)} required />
          <button className="btn btn-primary" disabled={busy || !selectedProgramme.active || !selectedDepartment.active || !selectedUnit?.active}>Add class / cohort</button>
        </form>
        <ul className="rows">{cohorts.map((cohort) => (
          <li key={cohort.id}>
            <span>{cohort.name}</span>
            {entryActions('academic_cohorts', cohort, loadCohorts)}
          </li>
        ))}</ul>
      </>}
      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={removeTarget?.step === 2 ? 'Confirm directory removal' : 'Review directory removal'}
        message={removeTarget?.step === 2
          ? `This is the final confirmation to remove "${removeTarget.row.name}". Linked student and payment records will be preserved.`
          : `Remove "${removeTarget?.row.name}"? If it has linked records, it will be deactivated; if unused, it will be permanently deleted.`}
        confirmLabel={removeTarget?.step === 2 ? 'Remove entry' : 'Continue'}
        busyLabel="Removing…"
        cancelLabel="Keep entry"
        busy={busy}
        onConfirm={confirmRemoveEntry}
        onCancel={() => setRemoveTarget(null)}
      />
    </section>
  );
}
