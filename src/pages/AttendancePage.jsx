import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock3, Info, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorState, LoadingScreen, PageTitle, EmptyState } from '../components/Feedback.jsx';
import RecordFilters, { applyRecordFilters, useRecordFilters } from '../components/RecordFilters.jsx';
import { api } from '../services/api.js';

// Asistencia por ficha práctica. Filtros para encontrar una ficha: sede, área, docente, asignatura y fechas.
export default function AttendancePage() {
  const [records, setRecords] = useState([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [filters, setFilters] = useRecordFilters();
  const load = useCallback(async () => { setLoading(true); setError(''); try { setRecords((await api('/records')).records.filter(r => r.type === 'Práctica')); } catch (e) { setError(e.message); } finally { setLoading(false); } }, []);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => applyRecordFilters(records, filters), [records, filters]);

  if (loading) return <LoadingScreen/>; if (error) return <ErrorState error={error} onRetry={load}/>;
  return <><PageTitle eyebrow="PARTICIPACIÓN" title="Asistencia y charla" subtitle="Consulta la participación vinculada a cada actividad práctica."/>
    <div className="callout info-callout"><Info size={18}/><span>La asistencia se toma desde cada ficha práctica abierta escaneando con la cámara el QR de la cédula o de la credencial digital INACAP; queda vinculada por RUT. Atrasos y ausencias los ajusta el docente.</span></div>
    <RecordFilters records={records} value={filters} onChange={setFilters}/>
    <div className="attendance-cards">{shown.map(record => { const people = record.attendance || []; const present = people.filter(p => p.state === 'Presente').length; const late = people.filter(p => p.state === 'Atraso').length; return <Link className="attendance-card" key={record.id} to={`/asistencia/${record.id}`}><div className="attendance-top"><div className="record-type-icon"><Users size={18}/></div><span className={`badge ${record.status === 'closed' ? 'success' : 'warning'}`}><i/>{record.status === 'closed' ? 'Cerrada' : 'En curso'}</span></div><strong>{record.activity}</strong><span className="attendance-sub">{record.section || 'Sin sección'} · {record.date}{record.specialty ? ` · ${record.specialty}` : ''}</span><div className="attendance-progress"><span style={{ width: `${people.length ? present / people.length * 100 : 0}%` }}/></div><div className="attendance-summary"><span><b>{present}</b> presentes</span><span><b>{late}</b> atrasos</span><span><b>{people.filter(p => p.state === 'Pendiente').length}</b> pendientes</span></div><div className="attendance-sub"><Clock3 size={13}/> Tema charla: {record.talkTopic || '—'}</div></Link>; })}{!shown.length && <EmptyState title="Sin asistencias registradas" text={records.length ? 'Ninguna ficha coincide con los filtros.' : 'Las actividades prácticas aparecerán aquí.'}/>}</div></>;
}
