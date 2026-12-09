import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { ErrorState, PageTitle, EmptyState } from '../components/Feedback.jsx';
import { Field } from '../components/RecordFields.jsx';
import { api } from '../services/api.js';
import { can } from '../lib/permissions.js';

const TABS = [
  { key: 'listado', label: 'Listado de fichas' },
  { key: 'cumplimiento', label: 'Cumplimiento' },
  { key: 'uso', label: 'Uso de EPP y medidas' },
  { key: 'historial', label: 'Historial por persona' },
  { key: 'accidentes', label: 'Accidentes' },
];
const fmt = v => String(v || '').replace('T', ' ');
const cleanCodeText = (code, num) => {
  const raw = String(code || '').trim();
  const stripped = raw.replace(/-[A-Z0-9]{15,32}$/, '');
  if (stripped !== raw) {
    const seq = /(\d+)$/.exec(String(num || ''))?.[1];
    return seq ? `${stripped}-${String(Number(seq)).padStart(3, '0')}` : stripped;
  }
  return raw || num || '—';
};
const FILTERED = ['listado', 'cumplimiento', 'uso'];
const EMPTY_FILTERS = { desde: '', hasta: '', sedeCode: '', areaCode: '', docente: '', asignatura: '', cumplimiento: '', q: '', persona: '', por: 'docente', momento: '' };

function csv(rows, headers) {
  const esc = v => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const body = [headers.map(h => esc(h.label)).join(';'), ...rows.map(r => headers.map(h => esc(h.get(r))).join(';'))].join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'reporte-asaa.csv' });
  a.click();
  URL.revokeObjectURL(url);
}

function Table({ rows, cols }) {
  if (!rows.length) return <EmptyState title="Sin resultados" text="No hay datos con estos filtros." />;
  return (
    <div className="table-card report-table">
      <table>
        <thead><tr>{cols.map(c => <th key={c.label}>{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id || i}>{cols.map(c => <td key={c.label}>{c.get(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export default function ReportsPage() {
  const { profile } = useAuth();
  const [tab, setTab] = useState('listado');
  const [f, setF] = useState(EMPTY_FILTERS);
  const [data, setData] = useState(null);
  const [opts, setOpts] = useState({ sedes: [], areas: [], docentes: [], asignaturas: [] });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));

  async function run(e, which = tab, customFilters = f) {
    e?.preventDefault();
    setBusy(true); setError('');
    try {
      const qs = new URLSearchParams({ report: which, ...Object.fromEntries(Object.entries(customFilters).filter(([, v]) => v)) });
      const r = await api(`/records?${qs}`);
      setData({ ...r, tab: which }); setOpts(o => ({ ...o, ...r.options }));
    } catch (err) { setError(err.message); setData(null); } finally { setBusy(false); }
  }
  function clearFilters() {
    setF(EMPTY_FILTERS);
    setError('');
    if (tab !== 'historial') run(null, tab, EMPTY_FILTERS);
    else setData(null);
  }
  useEffect(() => { if (tab !== 'historial') run(null, tab); else setData(null); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  async function backfill() {
    setNote(''); setError('');
    try {
      const r = await api('/records?action=backfill-numbers', { method: 'POST', body: {} });
      setNote(`${r.numeradas} fichas numeradas (${r.revisadas} revisadas).`);
    } catch (err) { setError(err.message); }
  }

  const sel = (k, label, list, allLabel = 'Todos') => (
    <Field label={label}><select value={f[k]} onChange={set(k)}><option value="">{allLabel}</option>{(list || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
  );
  const fichaCols = [
    { label: 'Ficha', get: r => r.numero || r.code }, { label: 'Fecha', get: r => r.date }, { label: 'Actividad', get: r => r.activity },
    { label: 'Sede', get: r => r.sede }, { label: 'Área', get: r => r.area }, { label: 'Docente', get: r => r.docente },
    { label: 'Asignatura', get: r => r.subjectCode }, { label: 'Estado', get: r => (r.status === 'closed' ? 'Cerrada' : 'En curso') },
    { label: 'Cumplimiento', get: r => (r.cumple ? 'Cumple' : `Pendiente: ${(r.faltas || []).join(', ')}`) },
  ];
  const cols = {
    listado: fichaCols,
    historial: [
      { label: 'Persona', get: r => r.persona }, { label: 'RUT', get: r => r.rut }, { label: 'Fecha', get: r => r.date },
      { label: 'Ficha', get: r => r.numero || r.code }, { label: 'Actividad', get: r => r.activity }, { label: 'Estado', get: r => r.estado },
      { label: 'Método', get: r => r.metodo }, { label: 'Hora', get: r => r.hora },
    ],
    accidentes: [
      { label: 'Fecha y hora', get: r => fmt(r.fechaHora) }, { label: 'Momento', get: r => r.momento }, { label: 'Ficha', get: r => r.recordNumero || cleanCodeText(r.recordCode, r.recordNumero) },
      { label: 'Sede', get: r => r.sede }, { label: 'Área', get: r => r.area }, { label: 'Lugar', get: r => r.place },
      { label: 'Afectados', get: r => (r.involucrados || []).map(p => `${p.nombre} (${p.rut})`).join(', ') },
      { label: 'Descripción', get: r => r.descripcion }, { label: 'Medidas', get: r => r.medidas },
    ],
    cumplimiento: [
      { label: 'Nombre', get: r => r.nombre }, { label: 'Fichas', get: r => r.total }, { label: 'Cerradas', get: r => r.cerradas },
      { label: 'Cumplen', get: r => r.cumplen }, { label: '% cumplimiento', get: r => `${r.porcentaje}%` },
    ],
  };
  // Solo se dibujan datos del mismo reporte: al cambiar de pestaña los datos anteriores tienen otra forma.
  const rows = data?.tab === tab ? data.items || data.groups || [] : [];

  return (
    <>
      <PageTitle eyebrow="ANÁLISIS" title="Reportes" subtitle="Cumplimiento, uso de medidas de seguridad, historial por persona y accidentes." />
      <div className="report-tabs">
        {TABS.map(t => <button key={t.key} type="button" className={`button small ${tab === t.key ? 'primary' : 'secondary'}`} onClick={() => { if (t.key !== tab) { setData(null); setTab(t.key); } }}>{t.label}</button>)}
      </div>
      <form className="filters-card" onSubmit={run}>
        <div className="filters-grid">
          <Field label="Desde"><input type="date" value={f.desde} max={f.hasta || undefined} onChange={set('desde')} /></Field>
          <Field label="Hasta"><input type="date" value={f.hasta} min={f.desde || undefined} onChange={set('hasta')} /></Field>
          {tab !== 'historial' && sel('sedeCode', 'Sede', opts.sedes, 'Todas las sedes')}
          {tab !== 'historial' && sel('areaCode', 'Área', opts.areas, 'Todas las áreas')}
          {FILTERED.includes(tab) && sel('docente', 'Docente', opts.docentes, 'Todos los docentes')}
          {FILTERED.includes(tab) && sel('asignatura', 'Asignatura', opts.asignaturas, 'Todas las asignaturas')}
          {FILTERED.includes(tab) && (
            <Field label="Cumplimiento"><select value={f.cumplimiento} onChange={set('cumplimiento')}><option value="">Todos</option><option value="cumple">Cumple</option><option value="no">Pendiente</option></select></Field>
          )}
          {tab === 'listado' && <Field label="Buscar"><input value={f.q} onChange={set('q')} placeholder="N.º, actividad o docente" /></Field>}
          {tab === 'cumplimiento' && (
            <Field label="Agrupar por"><select value={f.por} onChange={set('por')}><option value="docente">Docente</option><option value="area">Área</option><option value="sede">Sede</option></select></Field>
          )}
          {tab === 'accidentes' && (
            <Field label="Momento"><select value={f.momento} onChange={set('momento')}><option value="">Todos</option><option>Antes</option><option>Durante</option><option>Después</option></select></Field>
          )}
          {tab === 'historial' && (
            <label className="field field-span-2">
              <span>RUT o nombre <i>*</i></span>
              <input required minLength="3" value={f.persona} onChange={set('persona')} placeholder="12345678-5 o Ana Pérez" />
            </label>
          )}
        </div>
        <div className="filters-actions">
          <div className="filters-actions-group">
            <button className="button primary" disabled={busy}>{busy ? 'Consultando…' : 'Consultar'}</button>
            <button type="button" className="button secondary" disabled={busy} onClick={clearFilters}>Limpiar</button>
            {tab !== 'uso' && rows.length > 0 && <button type="button" className="button secondary" onClick={() => csv(rows, cols[tab])}><Download size={14} /> Exportar CSV</button>}
          </div>
          {can(profile, 'mantenedores', 'modificar') && <button type="button" className="button secondary" onClick={backfill}>Numerar fichas antiguas</button>}
        </div>
      </form>
      {note && <div className="form-success">{note}</div>}
      {data?.truncado && <div className="callout info-callout"><span>Se analizaron las últimas 500 fichas; acota las fechas para ver períodos anteriores.</span></div>}
      {error ? <ErrorState error={error} onRetry={run} /> : (
        <>
          {tab === 'uso' && data?.tab === 'uso' && data?.uso && (
            <>
              <p className="field-hint">Basado en {data.uso.fichas} fichas prácticas. La cifra es el número de fichas donde se marcó cada elemento.</p>
              {[['EPP', 'epp'], ['Medidas de control', 'controles'], ['Equipos de apoyo', 'equipos'], ['Riesgos', 'riesgos']].map(([label, key]) => (
                <div key={key}>
                  <h3>{label}</h3>
                  <Table rows={data.uso[key]} cols={[{ label: 'Elemento', get: r => r.nombre }, { label: 'Fichas', get: r => r.fichas }, { label: '% de fichas', get: r => `${data.uso.fichas ? Math.round(r.fichas * 100 / data.uso.fichas) : 0}%` }]} />
                </div>
              ))}
            </>
          )}
          {tab !== 'uso' && data?.tab === tab && <Table rows={rows} cols={cols[tab]} />}
        </>
      )}
    </>
  );
}
