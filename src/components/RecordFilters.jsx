import { useMemo, useState } from 'react';
import { Field } from './RecordFields.jsx';

export const EMPTY_FILTERS = { area: '', sede: '', docente: '', asignatura: '', from: '', to: '' };
const areaKey = r => r.areaCode || r.specialty || '';
const sedeKey = r => r.sedeCode || r.sede || '';
const docenteKey = r => r.docente || r.ownerName || '';

export const useRecordFilters = () => useState(EMPTY_FILTERS);

// Aplica los filtros comunes de Fichas ASAA y Asistencia a una lista de fichas.
export const applyRecordFilters = (records, f) => records.filter(r =>
  (!f.area || areaKey(r) === f.area) && (!f.sede || sedeKey(r) === f.sede) && (!f.docente || docenteKey(r) === f.docente)
  && (!f.asignatura || r.subjectCode === f.asignatura) && (!f.from || r.date >= f.from) && (!f.to || r.date <= f.to));

const options = (records, key, label) => [...new Map(records.filter(r => key(r)).map(r => [key(r), label(r)])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'));

// Filtros: área, sede, docente, asignatura y rango de fechas. Las opciones salen de las propias fichas.
export default function RecordFilters({ records, value, onChange }) {
  const opts = useMemo(() => ({
    area: options(records, areaKey, r => r.specialty || areaKey(r)),
    sede: options(records, sedeKey, r => r.sede || sedeKey(r)),
    docente: options(records, docenteKey, docenteKey),
    asignatura: options(records, r => r.subjectCode, r => r.subjectCode),
  }), [records]);
  const set = k => e => onChange({ ...value, [k]: e.target.value });
  const select = (k, label, all) => (
    <Field label={label}><select value={value[k]} onChange={set(k)}><option value="">{all}</option>{opts[k].map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></Field>
  );
  const dirty = Object.values(value).some(Boolean);
  return (
    <div className="filters-card">
      <div className="filters-grid">
        {select('sede', 'Sede', 'Todas las sedes')}
        {select('area', 'Área', 'Todas las áreas')}
        {select('docente', 'Docente', 'Todos los docentes')}
        {select('asignatura', 'Asignatura', 'Todas las asignaturas')}
        <Field label="Desde"><input type="date" value={value.from} max={value.to || undefined} onChange={set('from')} /></Field>
        <Field label="Hasta"><input type="date" value={value.to} min={value.from || undefined} onChange={set('to')} /></Field>
        <button type="button" className="button secondary filter-inline-btn" disabled={!dirty} onClick={() => onChange(EMPTY_FILTERS)}>Limpiar filtros</button>
      </div>
    </div>
  );
}
