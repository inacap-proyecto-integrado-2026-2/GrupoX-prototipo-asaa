import { useMemo, useState } from 'react';
import { Field } from './RecordFields.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { can } from '../lib/permissions.js';

export const EMPTY_FILTERS = { area: '', sede: '', docente: '', asignatura: '', from: '', to: '' };
const areaKey = r => r.areaCode || r.specialty || '';
const sedeKey = r => r.sedeCode || r.sede || '';
const docenteKey = r => r.ownerUid || '';
const docenteName = r => r.docente || r.ownerName || r.ownerUid || '';

// Sin permiso para ver todas las fichas, el docente queda fijo en quien tiene la sesión y no se puede cambiar.
export const useLockedFilters = () => {
  const { profile } = useAuth();
  return can(profile, 'fichas_todas', 'consultar') ? {} : { docente: profile?.uid || '' };
};
export const useRecordFilters = () => {
  const locked = useLockedFilters();
  return useState({ ...EMPTY_FILTERS, ...locked });
};

// Aplica los filtros comunes de Fichas ASAA y Asistencia a una lista de fichas.
export const applyRecordFilters = (records, f) => records.filter(r =>
  (!f.area || areaKey(r) === f.area) && (!f.sede || sedeKey(r) === f.sede) && (!f.docente || docenteKey(r) === f.docente)
  && (!f.asignatura || r.subjectCode === f.asignatura) && (!f.from || r.date >= f.from) && (!f.to || r.date <= f.to));

const options = (records, key, label) => [...new Map(records.filter(r => key(r)).map(r => [String(key(r)), String(label(r))])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'));

// Filtros: área, sede, docente, asignatura y rango de fechas. Las opciones salen de las propias fichas.
export default function RecordFilters({ records, value, onChange }) {
  const locked = useLockedFilters();
  const { profile } = useAuth();
  const opts = useMemo(() => ({
    area: options(records, areaKey, r => r.specialty || areaKey(r)),
    sede: options(records, sedeKey, r => r.sede || sedeKey(r)),
    docente: locked.docente && !records.some(r => docenteKey(r) === locked.docente) ? [[locked.docente, profile?.name || 'Mi sesión']] : options(records, docenteKey, docenteName),
    asignatura: options(records, r => r.subjectCode, r => r.subjectCode),
  }), [records, locked.docente, profile?.name]);
  const set = k => e => onChange({ ...value, [k]: e.target.value });
  const select = (k, label, all) => (
    <Field label={label}><select value={value[k]} onChange={set(k)} disabled={k in locked} title={k in locked ? 'Fijo según tu sesión' : undefined}><option value="">{all}</option>{opts[k].map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></Field>
  );
  const dirty = Object.entries(value).some(([k, v]) => v && !(k in locked));
  return (
    <div className="filters-card">
      <div className="filters-grid">
        {select('sede', 'Sede', 'Todas las sedes')}
        {select('area', 'Área', 'Todas las áreas')}
        {select('docente', 'Docente', 'Todos los docentes')}
        {select('asignatura', 'Asignatura', 'Todas las asignaturas')}
        <Field label="Desde"><input type="date" value={value.from} max={value.to || undefined} onChange={set('from')} /></Field>
        <Field label="Hasta"><input type="date" value={value.to} min={value.from || undefined} onChange={set('to')} /></Field>
        <button type="button" className="button secondary filter-inline-btn" disabled={!dirty} onClick={() => onChange({ ...EMPTY_FILTERS, ...locked })}>Limpiar filtros</button>
      </div>
    </div>
  );
}
