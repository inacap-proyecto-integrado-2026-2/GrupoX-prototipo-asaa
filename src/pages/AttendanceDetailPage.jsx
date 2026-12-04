import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ChevronDown, ExternalLink, QrCode } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { ErrorState, LoadingScreen, PageTitle } from '../components/Feedback.jsx';
import { api } from '../services/api.js';
import { can } from '../lib/permissions.js';

const formatDate = value =>
  value ? new Date(`${value}T12:00:00`).toLocaleDateString('es-CL', { day: '2-digit', month: 'long', year: 'numeric' }) : '—';

const Line = ({ label, value }) => (
  <div className="review-line"><span>{label}</span><strong>{value || '—'}</strong></div>
);
const Tags = ({ label, items = [] }) => (
  <div className="tag-group">
    <span>{label}</span>
    <div>{items.length ? items.map(item => <i key={item}>{item}</i>) : <small>Sin selección</small>}</div>
  </div>
);
const Accordion = ({ title, children, open = false }) => (
  <details className="accordion" open={open}>
    <summary><span>{title}</span><ChevronDown size={16} /></summary>
    <div className="accordion-body">{children}</div>
  </details>
);

// Detalle de asistencia de una ficha: arriba el resumen y la nómina; abajo, desplegables con el resto de la ficha.
export default function AttendanceDetailPage() {
  const { recordId } = useParams();
  const { profile } = useAuth();
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setRecord((await api(`/records/${recordId}`)).record); } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, [recordId]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <LoadingScreen />;
  if (error) return <ErrorState error={error} onRetry={load} />;

  const people = record.attendance || [];
  const count = state => people.filter(p => p.state === state).length;
  const canScan = ['open', 'correction_open'].includes(record.status) && can(profile, 'fichas', 'modificar') && (record.ownerUid === profile?.uid || profile?.role === 'admin');
  const stateClass = { Presente: 'present', Atraso: 'late', Ausente: 'absent' };

  return (
    <>
      <div className="flow-top">
        <Link className="back-link" to="/asistencia"><ArrowLeft size={17} /> Volver a asistencia</Link>
        <span className={`badge ${record.status === 'closed' ? 'success' : 'warning'}`}><i />{record.status === 'closed' ? 'Cerrada' : 'En curso'}</span>
      </div>
      <PageTitle
        eyebrow={record.numero ? `Ficha ${record.numero}` : record.code || record.id}
        title={record.activity}
        subtitle={`${record.section || 'Sin sección'} · ${record.place || 'Sin lugar'} · ${formatDate(record.date)}`}
      />
      <div className="detail-card">
        <div className="detail-card-head">
          <div><h2>Resumen y nómina de asistencia</h2><span>Responsable: {record.docente || '—'}</span></div>
          <div className="title-actions">
            {canScan && <Link className="button small primary" to={`/registros/${record.id}/asistencia`}><QrCode size={14} /> Tomar asistencia</Link>}
            <Link className="button small secondary" to={`/registros/${record.id}`}><ExternalLink size={14} /> Abrir ficha completa</Link>
          </div>
        </div>
        <div className="attendance-summary att-totals">
          <span><b>{people.length}</b> en nómina</span><span><b>{count('Presente')}</b> presentes</span>
          <span><b>{count('Atraso')}</b> atrasos</span><span><b>{count('Ausente')}</b> ausentes</span>
          <span><b>{count('Pendiente')}</b> pendientes</span>
        </div>
        <div className="attendee-list">
          {people.map((person, i) => (
            <div className="attendee-row" key={`${person.name}-${i}`}>
              <div className="avatar student-avatar">{(person.name || '?').split(' ').map(v => v[0]).slice(0, 2).join('')}</div>
              <strong>
                {person.name || 'Sin nombre'}
                {(person.matricula || person.rut) && <small> · {person.matricula || person.rut}</small>}
                {person.reason && <small className="attendee-note">Motivo: {person.reason}</small>}
              </strong>
              <span className={`attendance-state ${stateClass[person.state] || ''}`}>{person.state || 'Pendiente'}</span>
              <small>{person.method || 'Registro docente'} {person.time && `· ${String(person.time).slice(0, 16)}`}</small>
            </div>
          ))}
        </div>
        {!people.length && <div className="no-attendance">No se registraron participantes.</div>}
      </div>

      <div className="accordion-list">
        <Accordion title="Datos de la actividad">
          <div className="detail-fields">
            <Line label="Tipo" value={record.type} />
            <Line label="Especialidad" value={record.specialty} />
            <Line label="Sede" value={record.sede} />
            <Line label="Lugar" value={record.place} />
            <Line label="Nivel técnico" value={record.level} />
            <Line label="Nómina (asignatura · sección · período)" value={record.subjectCode ? `${record.subjectCode} · ${record.sectionCode || '—'} · ${record.period || '—'}` : ''} />
            <Line label="Origen" value={record.paper ? 'Transcrita desde papel' : 'Digital'} />
          </div>
        </Accordion>
        {record.type === 'Práctica' && (
          <>
            <Accordion title="Análisis de seguridad">
              <Tags label="Riesgos asociados" items={record.risks} />
              <Tags label="Medidas de control" items={record.controls} />
              <Tags label="EPP" items={record.ppe} />
              <Tags label="Equipos de apoyo" items={record.equipment} />
              <Tags label="Condiciones ambientales" items={record.environment} />
              <div className="detail-fields">
                <Line label="Personal ejecutante" value={(record.executionStaff || []).join(', ')} />
                <Line label="LOTO" value={record.loto ? 'Sí' : 'No'} />
                <Line label="FAR / dificultad" value={record.far ? `Sí · Lista ${record.farList || 'por especificar'}` : 'No'} />
                <Line label="Observaciones" value={record.observations} />
              </div>
            </Accordion>
            <Accordion title="Charla y toma de conocimiento">
              <div className="detail-fields">
                <Line label="Tema" value={record.talkTopic} />
                <Line label="Hora" value={record.talkStart} />
                <Line label="Duración" value={`${record.talkDuration || '—'} min`} />
                <Line label="Realizada" value={record.talkDone ? 'Sí' : 'No'} />
              </div>
            </Accordion>
          </>
        )}
      </div>
    </>
  );
}
