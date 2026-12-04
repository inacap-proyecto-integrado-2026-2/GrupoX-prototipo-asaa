import { useCallback, useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { ErrorState, LoadingScreen, PageTitle, EmptyState } from '../components/Feedback.jsx';
import { Field } from '../components/RecordFields.jsx';
import { api } from '../services/api.js';
import { actionLabel, contextText } from '../lib/auditLabels.js';

const EMPTY = { usuario: '', desde: '', hasta: '', accion: '', ficha: '', areaCode: '' };

export default function AuditPage() {
  const [events, setEvents] = useState([]);
  const [actions, setActions] = useState([]);
  const [areas, setAreas] = useState([]);
  const [filters, setFilters] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async f => {
    setLoading(true); setError('');
    try {
      const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
      const r = await api(`/audit${qs ? `?${qs}` : ''}`);
      setEvents(r.events);
      setActions(a => (a.length ? a : r.actions));
      setAreas(a => (a.length ? a : r.areas));
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(EMPTY); }, [load]);
  const set = k => e => setFilters(f => ({ ...f, [k]: e.target.value }));
  const submit = e => { e.preventDefault(); load(filters); };
  const clear = () => { setFilters(EMPTY); load(EMPTY); };

  if (error) return <ErrorState error={error} onRetry={() => load(filters)} />;
  return (
    <>
      <PageTitle eyebrow="TRAZABILIDAD" title="Auditoría" subtitle="Qué hizo cada persona, cuándo y sobre qué ficha." />
      <form className="filters-card" onSubmit={submit}>
        <div className="filters-grid cols-3">
          <Field label="Usuario"><input value={filters.usuario} onChange={set('usuario')} placeholder="Correo o perfil" /></Field>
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
      <div className="callout info-callout"><History size={17} /><span>Se revisan los últimos 500 eventos y se muestran hasta 200. Los registros se escriben desde el servidor y no se pueden editar.</span></div>
      {loading ? <LoadingScreen /> : (
        <div className="table-card audit-table">
          {events.map(event => (
            <div className="audit-row" key={event.id}>
              <div className="audit-marker"><History size={14} /></div>
              <div className="audit-event">
                <strong>{actionLabel(event.action)}</strong>
                <span>{event.actorEmail || 'Sistema'} · {event.actorRole}{event.recordLabel ? ` · ${event.recordLabel}` : ''}</span>
                <small>{event.createdAt?._seconds ? new Date(event.createdAt._seconds * 1000).toLocaleString('es-CL') : 'Fecha registrada por el servidor'}</small>
              </div>
              <div className="audit-context">{contextText(event)}</div>
            </div>
          ))}
          {!events.length && <EmptyState title="Sin eventos" text="No hay eventos de auditoría con esos filtros." />}
        </div>
      )}
    </>
  );
}
