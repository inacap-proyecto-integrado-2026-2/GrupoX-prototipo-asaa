import { useState } from 'react';
import { Field } from './RecordFields.jsx';
import { searchKey } from '../lib/fichaCatalog.js';

const sectionKey = (sectionCode, period) => `${sectionCode}|${period}`;
const legacySpecialties = ['Electricidad y Electrónica', 'Automatización y Robótica', 'Tecnologías de Información y Ciberseguridad', 'Otra especialidad'];

// Sede, área, carrera, nivel, jornada, asignatura y sección de la ficha, elegidos en cascada desde los datos importados.
// Todos los filtros son opcionales: se puede buscar la asignatura directamente por código o nombre.
// Si aún no hay datos importados (o el catálogo no carga), vuelve a campos de texto.
export default function NominaFields({ draft, setDraft, catalog, failed, profile }) {
  const [query, setQuery] = useState('');
  const set = changes => setDraft(current => ({ ...current, ...changes }));
  const subjectCode = draft.subjectCode || '';
  const sectionValue = draft.sectionCode && draft.period ? sectionKey(draft.sectionCode, draft.period) : '';

  if (!catalog && !failed) return <Field label="Asignatura y sección (nómina)"><select disabled><option>Cargando asignaturas…</option></select></Field>;

  if (failed || !catalog.subjects.length) {
    return <>
      <Field label="Sede"><input maxLength="150" value={draft.sede || ''} onChange={e => set({ sede: e.target.value })}/></Field>
      <Field label="Área">
        <select value={draft.specialty} onChange={e => set({ specialty: e.target.value })}>{legacySpecialties.map(s => <option key={s}>{s}</option>)}</select>
      </Field>
      <Field label="Carrera"><input maxLength="150" value={draft.career || ''} onChange={e => set({ career: e.target.value })} placeholder="Ej. Ingeniería en Automatización"/></Field>
      <Field label="Código de asignatura (nómina)"><input maxLength="80" value={subjectCode} onChange={e => set({ subjectCode: e.target.value.trim() })} placeholder="Ej. EEL401"/></Field>
      <Field label="Sección (nómina)"><input maxLength="80" value={draft.sectionCode || ''} onChange={e => set({ sectionCode: e.target.value.trim() })} placeholder="Ej. C1"/></Field>
      <Field label="Período (nómina)"><input maxLength="80" value={draft.period || ''} onChange={e => set({ period: e.target.value.trim() })} placeholder="Ej. 2026-2"/></Field>
      <p className="nomina-hint">{failed ? 'No se pudo cargar el catálogo; escribe los códigos manualmente.' : 'Aún no hay asignaturas importadas. Un administrador puede cargarlas en “Importar datos”.'}</p>
    </>;
  }

  const { subjects, sections, sedes = [], areas = [], careers = [], jornadas = [] } = catalog;
  // Áreas a las que pertenece el usuario (por sus especialidades): si es una sola, se propone como filtro.
  const myAreas = [...new Set((profile?.especialidades || []).map(c => careers.find(x => x.code === c)?.areaCode).filter(Boolean))];

  const areaOptions = areas.filter(a => !draft.sedeCode || a.sedeCode === draft.sedeCode);
  const careerOptions = careers.filter(c => !draft.areaCode || c.areaCode === draft.areaCode).filter(c => !draft.sedeCode || areas.find(a => a.code === c.areaCode)?.sedeCode === draft.sedeCode);
  const levelOptions = [...new Set(subjects.filter(s => !draft.careerCode || s.careerCode === draft.careerCode).map(s => s.level).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  const jornadaOptions = jornadas.filter(j => sections.some(s => s.jornada === j.code));

  const subjectMatches = subject =>
    (!draft.sedeCode || subject.sedeCode === draft.sedeCode) && (!draft.areaCode || subject.areaCode === draft.areaCode) &&
    (!draft.careerCode || subject.careerCode === draft.careerCode) && (!draft.levelCode || subject.level === draft.levelCode) &&
    (!draft.jornadaCode || sections.some(s => s.subjectCode === subject.code && s.jornada === draft.jornadaCode));
  const filtered = subjects.filter(subjectMatches);
  const q = searchKey(query);
  const results = (q ? filtered.filter(s => searchKey(s.code).includes(q) || searchKey(s.name).includes(q)) : filtered).slice(0, 8);

  const chosen = subjects.find(s => s.code === subjectCode);
  const subjectSections = sections.filter(s => s.subjectCode === subjectCode && (!draft.jornadaCode || s.jornada === draft.jornadaCode));
  const unknownSection = sectionValue && !subjectSections.some(s => sectionKey(s.sectionCode, s.period) === sectionValue);
  const label = (code, section) => `${code} ${subjects.find(s => s.code === code)?.name || code} · Sección ${section.sectionCode}`;
  // Una misma sección puede existir en dos jornadas: se ofrece una sola opción por sección/período.
  const uniqueSections = [...new Map(subjectSections.map(s => [sectionKey(s.sectionCode, s.period), s])).values()];

  const nameOf = (list, code) => list.find(x => x.code === code)?.name || '';
  const chooseSede = code => {
    const keepRoom = !code || !draft.roomCode || (catalog.salas || []).some(r => r.code === draft.roomCode && r.sedeCode === code);
    set({
      sedeCode: code,
      sede: nameOf(sedes, code),
      areaCode: '',
      careerCode: '',
      career: '',
      specialty: '',
      ...(keepRoom ? {} : { roomCode: '', place: draft.place === 'Terreno' ? 'Terreno' : '' }),
    });
  };
  const chooseArea = code => set({ areaCode: code, specialty: nameOf(areas, code), careerCode: '', career: '' });
  const chooseCareer = code => set({ careerCode: code, career: nameOf(careers, code) });

  function chooseSubject(subject) {
    const options = sections.filter(s => s.subjectCode === subject.code);
    const only = new Set(options.map(s => sectionKey(s.sectionCode, s.period))).size === 1 ? options[0] : null;
    const nextCareerCode = draft.careerCode || subject.careerCode;
    set({
      subjectCode: subject.code,
      sectionCode: only?.sectionCode || '',
      period: only?.period || '',
      ...(only ? { section: label(subject.code, only) } : {}),
      // La asignatura completa los filtros que estaban vacíos.
      sedeCode: draft.sedeCode || subject.sedeCode, sede: draft.sede || subject.sede,
      areaCode: draft.areaCode || subject.areaCode, specialty: draft.areaCode ? draft.specialty : nameOf(areas, subject.areaCode) || draft.specialty,
      careerCode: nextCareerCode,
      career: draft.career || nameOf(careers, nextCareerCode) || subject.career || '',
      levelCode: draft.levelCode || subject.level,
    });
    setQuery('');
  }
  const clearSubject = () => set({ subjectCode: '', sectionCode: '', period: '', section: '' });

  function chooseSection(value) {
    const picked = uniqueSections.find(s => sectionKey(s.sectionCode, s.period) === value);
    if (!picked) { set({ sectionCode: '', period: '' }); return; }
    set({ sectionCode: picked.sectionCode, period: picked.period, section: label(subjectCode, picked), jornadaCode: draft.jornadaCode || (new Set(subjectSections.filter(s => sectionKey(s.sectionCode, s.period) === value).map(s => s.jornada)).size === 1 ? picked.jornada : '') });
  }

  return <>
    <Field label="Sede">
      <select value={draft.sedeCode || ''} onChange={e => chooseSede(e.target.value)}>
        <option value="">{draft.sede && !draft.sedeCode ? `${draft.sede} (sin código)` : 'Todas las sedes'}</option>
        {sedes.map(s => <option key={s.code} value={s.code}>{s.name}</option>)}
      </select>
    </Field>
    <Field label="Área (filtro)">
      <select value={draft.areaCode || ''} onChange={e => chooseArea(e.target.value)}>
        <option value="">{draft.specialty && !draft.areaCode ? `${draft.specialty} (sin código)` : 'Todas las áreas'}</option>
        {areaOptions.map(a => <option key={a.code} value={a.code}>{a.name}{myAreas.includes(a.code) ? ' · mi área' : ''}</option>)}
      </select>
    </Field>
    <Field label="Carrera">
      <select value={draft.careerCode || ''} onChange={e => chooseCareer(e.target.value)}>
        <option value="">{draft.career && !draft.careerCode ? `${draft.career} (sin código)` : 'Todas las carreras'}</option>
        {careerOptions.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
      </select>
    </Field>
    <Field label="Nivel (semestre)">
      <select value={draft.levelCode || ''} onChange={e => set({ levelCode: e.target.value })}>
        <option value="">Todos los niveles</option>
        {levelOptions.map(l => <option key={l}>{l}</option>)}
      </select>
    </Field>
    <Field label="Jornada">
      <select value={draft.jornadaCode || ''} onChange={e => set({ jornadaCode: e.target.value })}>
        <option value="">Todas las jornadas</option>
        {jornadaOptions.map(j => <option key={j.code} value={j.code}>{j.name}</option>)}
      </select>
    </Field>
    {/* div y no <label>: dentro de un label, tocar el nombre de la asignatura activaba "Cambiar" y la borraba */}
    <div className="field">
      <span>Asignatura (buscar por código o nombre)</span>
      {chosen || subjectCode ? (
        <div className="subject-picked">
          <span>{subjectCode} · {chosen?.name || 'no está en el catálogo actual'}</span>
          <button type="button" className="text-button" onClick={clearSubject}>Cambiar</button>
        </div>
      ) : (
        <>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Ej. EEL401 o Circuitos" autoComplete="off"/>
          <ul className="subject-results" role="listbox">
            {results.map(s => <li key={s.code}><button type="button" onClick={() => chooseSubject(s)}><strong>{s.code}</strong> {s.name}<small>{s.career}{s.level ? ` · ${s.level}` : ''}</small></button></li>)}
            {!results.length && <li className="subject-empty">Sin asignaturas con esos filtros.</li>}
          </ul>
        </>
      )}
    </div>
    <Field label="Sección y período">
      <select value={sectionValue} disabled={!subjectCode} onChange={e => chooseSection(e.target.value)}>
        <option value="">{!subjectCode ? 'Elige primero la asignatura' : uniqueSections.length ? 'Selecciona la sección' : 'Sin secciones para esta asignatura'}</option>
        {unknownSection && <option value={sectionValue}>Sección {draft.sectionCode} · {draft.period} (no está en el catálogo actual)</option>}
        {uniqueSections.map(s => <option key={sectionKey(s.sectionCode, s.period)} value={sectionKey(s.sectionCode, s.period)}>Sección {s.sectionCode} · {s.period} · {s.students} estudiante{s.students === 1 ? '' : 's'}</option>)}
      </select>
    </Field>
  </>;
}
