import { useCallback, useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { ErrorState, LoadingScreen, PageTitle, EmptyState } from '../components/Feedback.jsx';
import { Field } from '../components/RecordFields.jsx';
import { api } from '../services/api.js';
import { actionLabel, contextText } from '../lib/auditLabels.js';

const when = event => (event.createdAt?._seconds ? new Date(event.createdAt._seconds * 1000).toLocaleString('es-CL') : '—');
const EMPTY = { usuario: '', desde: '', hasta: '', accion: '', ficha: '', areaCode: '' };

// Al entrar solo se cargan las opciones de los filtros; los eventos se consultan al presionar "Filtrar".
export default function AuditPage() {
  const [events, setEvents] = useState(null);
  const [actions, setActions] = useState([]);
  const [areas, setAreas] = useState([]);
  const [users, setUsers] = useState([]);
  const [filters, setFilters] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async f => {
    setLoading(true); setError('');
    try {
      const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
      const r = await api(`/audit${qs ? `?${qs}` : ''}`);
      setEvents(r.events);
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    api('/audit?options=1').then(r => { setActions(r.actions); setAreas(r.areas); setUsers(r.users || []); }).catch(e => setError(e.message));
  }, []);
  const set = k => e => setFilters(f => ({ ...f, [k]: e.target.value }));
  const submit = e => { e.preventDefault(); load(filters); };
  const clear = () => { setFilters(EMPTY); setEvents(null); };

  if (error) return <ErrorState error={error} onRetry={() => { setError(''); if (events) load(filters); }} />;
  return (
    <>
      <PageTitle eyebrow="TRAZABILIDAD" title="Auditoría" subtitle="Qué hizo cada persona, cuándo y sobre qué ficha." />
      <form className="filters-card" onSubmit={submit}>
        <div className="filters-grid cols-3">
          <Field label="Usuario">
            <input list="audit-users" value={filters.usuario} onChange={set('usuario')} placeholder="Escribe para buscar un usuario" autoComplete="off" />
            <datalist id="audit-users">{users.map(u => <option key={u.email} value={u.email}>{u.name}</option>)}</datalist>
          </Field>
          <Field label="Acción"><select value={filters.accion} onChange={set('accion')}><option value="">Todas las acciones</option>{actions.map(a => <option key={a} value={a}>{actionLabel(a)}</option>)}</select></Field>
          <Field label="Área"><select value={filters.areaCode} onChange={set('areaCode')}><option value="">Todas las áreas</option>{areas.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}</select></Field>
          <Field label="Ficha"><input value={filters.ficha} onChange={set('ficha')} placeholder="2026-014 o nombre" /></Field>
          <Field label="Desde"><input type="date" value={filters.desde} max={filters.hasta || undefined} onChange={set('desde')} /></Field>
          <Field label="Hasta"><input type="date" value={filters.hasta} min={filters.desde || undefined} onChange={set('hasta')} /></Field>
        </div>
        <div className="filters-actions">
          <div className="filters-actions-group">
            <button className="button primary" disabled={loading}>Filtrar</button>
            <button type="button" className="button secondary" disabled={loading} onClick={clear}>Limpiar</button>
          </div>
        </div>
      </form>
      <div className="callout info-callout"><History size={17} /><span>Los eventos se consultan al presionar “Filtrar”. Se revisan los últimos 500 y se muestran hasta 200. Los registros se escriben desde el servidor y no se pueden editar.</span></div>
      {loading ? <LoadingScreen /> : events && (
        events.length ? (
          <div className="table-card report-table">
            <table>
              <thead><tr><th>Fecha/Hora</th><th>Usuario</th><th>Perfil</th><th>Acción</th><th>Ficha</th><th>Detalle</th></tr></thead>
              <tbody>
                {events.map(event => (
                  <tr key={event.id}>
                    <td>{when(event)}</td>
                    <td>{event.actorEmail || 'Sistema'}</td>
                    <td>{event.actorRole || '—'}</td>
                    <td>{actionLabel(event.action)}</td>
                    <td>{event.recordLabel || '—'}</td>
                    <td>{contextText(event) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState title="Sin eventos" text="No hay eventos de auditoría con esos filtros." />
      )}
    </>
  );
}
