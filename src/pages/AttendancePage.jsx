import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock3, Info, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorState, LoadingScreen, PageTitle, EmptyState } from '../components/Feedback.jsx';
import { Field } from '../components/RecordFields.jsx';
import { api } from '../services/api.js';

const areaKey = record => record.areaCode || record.specialty || '';

// Asistencia por ficha práctica. Solo los filtros útiles para encontrar una ficha: área y rango de fechas.
export default function AttendancePage() {
  const [records, setRecords] = useState([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [area, setArea] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const load = useCallback(async () => { setLoading(true); setError(''); try { setRecords((await api('/records')).records.filter(r => r.type === 'Práctica')); } catch (e) { setError(e.message); } finally { setLoading(false); } }, []);
  useEffect(() => { load(); }, [load]);

  const areas = useMemo(() => [...new Map(records.filter(areaKey).map(r => [areaKey(r), r.specialty || areaKey(r)])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es')), [records]);
  const shown = useMemo(() => records.filter(r => (!area || areaKey(r) === area) && (!from || r.date >= from) && (!to || r.date <= to)), [records, area, from, to]);

  if (loading) return <LoadingScreen/>; if (error) return <ErrorState error={error} onRetry={load}/>;
  return <><PageTitle eyebrow="PARTICIPACIÓN" title="Asistencia y charla" subtitle="Consulta la participación vinculada a cada actividad práctica."/>
    <div className="callout info-callout"><Info size={18}/><span>La asistencia se toma desde cada ficha práctica abierta escaneando con la cámara el QR de la cédula o de la credencial digital INACAP; queda vinculada por RUT. Atrasos y ausencias los ajusta el docente.</span></div>
    <div className="filters-card">
      <div className="filters-grid attendance-filters-grid">
        <Field label="Área"><select value={area} onChange={e => setArea(e.target.value)}><option value="">Todas las áreas</option>{areas.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></Field>
        <Field label="Desde"><input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)}/></Field>
        <Field label="Hasta"><input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)}/></Field>
        <button type="button" className="button secondary filter-inline-btn" disabled={!area && !from && !to} onClick={() => { setArea(''); setFrom(''); setTo(''); }}>Limpiar filtros</button>
      </div>
    </div>
    <div className="attendance-cards">{shown.map(record => { const people = record.attendance || []; const present = people.filter(p => p.state === 'Presente').length; const late = people.filter(p => p.state === 'Atraso').length; return <Link className="attendance-card" key={record.id} to={`/asistencia/${record.id}`}><div className="attendance-top"><div className="record-type-icon"><Users size={18}/></div><span className={`badge ${record.status === 'closed' ? 'success' : 'warning'}`}><i/>{record.status === 'closed' ? 'Cerrada' : 'En curso'}</span></div><strong>{record.activity}</strong><span className="attendance-sub">{record.section || 'Sin sección'} · {record.date}{record.specialty ? ` · ${record.specialty}` : ''}</span><div className="attendance-progress"><span style={{ width: `${people.length ? present / people.length * 100 : 0}%` }}/></div><div className="attendance-summary"><span><b>{present}</b> presentes</span><span><b>{late}</b> atrasos</span><span><b>{people.filter(p => p.state === 'Pendiente').length}</b> pendientes</span></div><div className="attendance-sub"><Clock3 size={13}/> Tema charla: {record.talkTopic || '—'}</div></Link>; })}{!shown.length && <EmptyState title="Sin asistencias registradas" text={records.length ? 'Ninguna ficha coincide con los filtros.' : 'Las actividades prácticas aparecerán aquí.'}/>}</div></>;
}
