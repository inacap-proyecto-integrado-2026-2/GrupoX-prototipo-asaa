import { useEffect, useState } from 'react';
import { Download, FileUp, Info } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { PageTitle } from '../components/Feedback.jsx';
import { api } from '../services/api.js';
import './import.css';

// Los 6 archivos de la importación masiva, en el orden recomendado (cada uno puede depender del anterior).
const specs = {
  sedes: { label: '1. Sedes', columns: ['codigo', 'nombre', 'comuna'], example: 'SPP,San Pedro de la Paz,San Pedro de la Paz', note: 'Las sedes también se pueden crear a mano en Mantenedores.' },
  asignaturas: {
    label: '2. Asignaturas',
    columns: ['codigo_sede', 'cod_area', 'nombre_area', 'cod_carrera', 'nombre_carrera', 'cod_nivel', 'nombre_nivel', 'cod_asignatura', 'nombre_asignatura'],
    example: 'SPP,ELE,Electricidad y Electrónica,IEL,Ingeniería Eléctrica,N4,Nivel 4,EEL-401,Laboratorio de Circuitos',
    note: 'Crea áreas, carreras y asignaturas. El código de asignatura se normaliza sin guion y es el mismo para todas las sedes. Requiere las sedes.',
  },
  secciones: { label: '3. Secciones', columns: ['cod_jornada', 'cod_carrera', 'cod_nivel', 'cod_seccion', 'cod_asignatura', 'periodo'], example: 'D,IEL,N4,C1,EEL401,2026-2', note: 'Jornada D (diurno) o V (vespertino). Requiere las asignaturas.' },
  salas: { label: '4. Salas', columns: ['cod_sala', 'nombre_sala'], optional: ['cod_sede'], example: 'A401,Laboratorio de Electrónica', note: 'Elige la sede abajo, o agrega una columna opcional cod_sede para mezclar sedes.', needsSede: true },
  estudiantes: {
    label: '5. Estudiantes (nómina)',
    columns: ['rut', 'nombre'],
    optional: ['cod_credencial_digital', 'cod_asignatura', 'cod_seccion', 'periodo'],
    example: '12345678-5,Ana Ejemplo,,EEL401,C1,2026-2',
    note: 'El escáner lee el RUN del QR de la cédula o de la credencial digital, así que el RUT basta. cod_credencial_digital es opcional y sirve de respaldo si el QR trae otro código. Para matricular en una sección, completa cod_asignatura, cod_seccion y periodo; requiere las secciones.',
  },
  usuarios: {
    label: '6. Usuarios',
    columns: ['rut', 'nombre', 'correo', 'clave'],
    optional: ['perfil', 'especialidad'],
    example: '11111111-1,Docente Ejemplo,docente@ejemplo.cl,ClaveSegura123,docente,IEL|ELE',
    sample: '11111111-1,Docente Ejemplo,docente@ejemplo.cl,ClaveSegura123,docente,IEL|ELE',
    note: 'Perfil: docente, panol, prevencion, gerencia, jefatura, coordinacion o admin (por defecto docente). Los estudiantes no son usuarios. Especialidad: uno o varios cod_carrera separados por |. La clave (mín. 8 caracteres) solo crea la cuenta en Firebase y no se guarda.',
  },
};

// Excel en Windows en español guarda "CSV (delimitado por comas)" en Windows-1252, no en UTF-8.
// Se intenta UTF-8 estricto y, si el archivo no lo es, se lee como Windows-1252 para no dañar ñ ni tildes.
async function readCsvText(file) {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}

function parseCsv(text, required, optional = []) {
  const input = text.replace(/^﻿/, '');
  // Excel en español exporta con ";": se detecta según la primera línea.
  const firstLine = input.split(/\r?\n/, 1)[0];
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const lines = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted && char === '"' && input[i + 1] === '"') { field += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) { row.push(field.trim()); field = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && input[i + 1] === '\n') i++;
      row.push(field.trim()); if (row.some(Boolean)) lines.push(row); row = []; field = '';
    } else field += char;
  }
  if (quoted) throw new Error('El archivo tiene comillas sin cerrar.');
  row.push(field.trim()); if (row.some(Boolean)) lines.push(row);
  if (lines.length < 2) throw new Error('El CSV debe incluir encabezados y al menos una fila.');
  const headers = lines[0].map(value => value.trim().toLowerCase());
  if (new Set(headers).size !== headers.length) throw new Error('Hay encabezados repetidos.');
  const missing = required.filter(column => !headers.includes(column));
  if (missing.length) throw new Error(`Faltan columnas: ${missing.join(', ')}.`);
  const known = [...required, ...optional];
  return lines.slice(1).map(values => Object.fromEntries(headers.filter(h => known.includes(h)).map(h => [h, values[headers.indexOf(h)] || ''])));
}

function downloadTemplate(type) {
  const spec = specs[type];
  const columns = [...spec.columns, ...(spec.optional || [])];
  const blob = new Blob([`﻿${columns.join(',')}\n${spec.sample || spec.example}\n`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: `plantilla_${type}.csv` });
  link.click();
  URL.revokeObjectURL(url);
}

export default function ImportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryType = searchParams.get('tipo') || searchParams.get('type');
  const [type, setType] = useState(() => (queryType && Object.prototype.hasOwnProperty.call(specs, queryType) ? queryType : 'sedes'));
  const [rows, setRows] = useState([]); const [fileName, setFileName] = useState('');
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [skipped, setSkipped] = useState([]); const [busy, setBusy] = useState(false);
  const [sedes, setSedes] = useState([]); const [sede, setSede] = useState('');
  const spec = specs[type];
  const previewColumns = [...spec.columns, ...(spec.optional || []).filter(c => rows.some(r => r[c]))];

  useEffect(() => {
    if (queryType && Object.prototype.hasOwnProperty.call(specs, queryType)) {
      setType(prev => (prev === queryType ? prev : queryType));
    }
  }, [queryType]);

  useEffect(() => {
    api('/mantenedores?resource=sedes').then(r => setSedes(r.items)).catch(() => setSedes([]));
  }, []);

  const reset = () => { setRows([]); setFileName(''); setError(''); setNotice(''); setSkipped([]); };
  function handleTypeChange(event) {
    const next = event.target.value;
    setType(next);
    setSearchParams({ tipo: next }, { replace: true });
    reset();
  }
  async function chooseFile(event) {
    const file = event.target.files?.[0]; reset();
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') || file.size > 2_000_000) { setError('Selecciona un CSV de hasta 2 MB.'); return; }
    try { setRows(parseCsv(await readCsvText(file), spec.columns, spec.optional)); setFileName(file.name); }
    catch (e) { setError(e.message); }
  }
  async function importRows() {
    setBusy(true); setError(''); setNotice(''); setSkipped([]);
    try {
      const result = await api('/imports', { method: 'POST', body: { type, rows, ...(spec.needsSede ? { sede } : {}) } });
      const extra = result.enrolled !== undefined ? ` (${result.enrolled} matrículas en secciones)` : '';
      setNotice(`Importación completada: ${result.imported} registros${extra}. Colecciones: ${result.collections.join(', ')}.`);
      setSkipped(result.skipped || []); setRows([]); setFileName('');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  return <><PageTitle eyebrow="DATOS ACADÉMICOS" title="Importar datos" subtitle="Carga masiva de sedes, asignaturas, secciones, salas, estudiantes y usuarios desde archivos CSV."/>
    <div className="callout info-callout"><Info size={18}/><span>Solo administradores pueden importar. Se valida todo el archivo antes de guardar: si una fila tiene un error, no se guarda nada y se indica la fila. Importa en el orden numerado. Usa información ficticia en el entorno de prueba.</span></div>
    {error && <div className="form-error inline-error" role="alert">{error}</div>}{notice && <div className="form-success" role="status">{notice}</div>}
    {skipped.length > 0 && <div className="form-error inline-error" role="alert"><strong>{skipped.length} filas no se crearon:</strong> {skipped.map(s => `fila ${s.row} (${s.reason})`).join('; ')}.</div>}
    <section className="form-card">
      <div className="import-top-grid">
        <label className="field import-type-field">
          <span>Tipo de archivo</span>
          <select value={type} disabled={busy} onChange={handleTypeChange}>
            {Object.entries(specs).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
          </select>
        </label>
        <div className="field import-columns-field">
          <span>Columnas del CSV (UTF-8, separado por coma o punto y coma)</span>
          <div className="import-columns-box">
            {spec.columns.map(col => <code key={col} className="import-col-tag">{col}</code>)}
            {spec.optional?.length > 0 && (
              <>
                <span className="import-col-sep">Opcionales:</span>
                {spec.optional.map(col => <code key={col} className="import-col-tag is-optional">{col}</code>)}
              </>
            )}
          </div>
        </div>
      </div>
      <p className="muted import-note">{spec.note}</p>
      <div className="import-example-bar">
        <div className="import-example-text">
          Ejemplo: <code>{spec.sample || spec.example}</code>
        </div>
        <button type="button" className="button secondary" onClick={() => downloadTemplate(type)}>
          <Download size={14}/> Descargar plantilla
        </button>
      </div>
      {spec.needsSede && (
        <label className="field import-sede-field">
          <span>Sede de las salas (si el archivo no trae cod_sede)</span>
          <select value={sede} disabled={busy} onChange={e => setSede(e.target.value)}>
            <option value="">Selecciona…</option>
            {sedes.map(s => <option key={s.id} value={s.cod_sede}>{s.cod_sede} · {s.nombre}</option>)}
          </select>
        </label>
      )}
      <label className="field import-file">
        <span>Archivo CSV</span>
        <input key={type} type="file" accept=".csv,text/csv" disabled={busy} onChange={chooseFile}/>
      </label>
      {fileName && <p className="muted">{fileName} · {rows.length} filas detectadas</p>}
      {rows.length > 0 && <div className="table-card import-preview"><div className="user-table-head"><strong>Vista previa</strong><span>Primeras {Math.min(5, rows.length)} de {rows.length}</span></div><div className="import-preview-grid" style={{'--columns': previewColumns.length}}>{previewColumns.map(col => <strong key={col}>{col}</strong>)}{rows.slice(0, 5).flatMap((row, i) => previewColumns.map(col => <span key={`${i}-${col}`}>{col === 'clave' ? '••••••••' : row[col] || '—'}</span>))}</div></div>}
      <div className="import-actions">
        <button className="button primary" disabled={!rows.length || busy} onClick={importRows}><FileUp size={16}/>{busy ? 'Importando…' : `Importar ${rows.length || ''} filas`}</button>
      </div>
    </section>
  </>;
}
