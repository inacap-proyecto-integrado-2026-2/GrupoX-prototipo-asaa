import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Download,
  HardHat,
  History,
  Info,
  LockKeyhole,
  Pencil,
  Printer,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { canCreateRecords } from '../lib/permissions.js';
import { ErrorState, LoadingScreen, PageTitle } from '../components/Feedback.jsx';
import { api, apiDownload } from '../services/api.js';
import { can } from '../lib/permissions.js';
import { getOfflineRecords } from '../lib/offlineStore.js';
import './accident.css';

const cleanDisplayCode = record => {
  const raw = String(record?.code || '').trim();
  const stripped = raw.replace(/-[A-Z0-9]{15,32}$/, '');
  if (stripped !== raw) {
    const seq = /(\d+)$/.exec(String(record?.numeroSeq || record?.numero || ''))?.[1];
    return seq ? `${stripped}-${String(Number(seq)).padStart(3, '0')}` : stripped;
  }
  return raw || record?.numero || '';
};

const formatDate = value =>
  value
    ? new Date(`${value}T12:00:00`).toLocaleDateString('es-CL', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : '—';
const canApprove = profile => can(profile, 'correcciones', 'modificar');

export default function RecordDetailPage() {
  const { recordId } = useParams();
  const { profile } = useAuth();
  const [record, setRecord] = useState(null);
  const [corrections, setCorrections] = useState([]);
  const [accidents, setAccidents] = useState([]);
  const [openAccident, setOpenAccident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false); // solo el botón de PDF muestra "Generando PDF…"
  const [printingAccidentId, setPrintingAccidentId] = useState('');
  const [message, setMessage] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api(`/records/${recordId}`);
      setRecord(result.record);
      if (canApprove(profile) || result.record.ownerUid === profile?.uid) {
        const c = await api(`/records/${recordId}/corrections`);
        setCorrections(c.corrections);
      }
      if (can(profile, 'accidentes', 'consultar')) {
        setAccidents((await api(`/records/${recordId}/accidents`).catch(() => ({ accidents: [] }))).accidents);
      }
    } catch (e) {
      if (e.code === 'network_offline' || !navigator.onLine) {
        const cached = (await getOfflineRecords(profile?.uid)).find(r => r.id === recordId);
        if (cached) {
          setRecord(cached);
          setMessage('Visualizando ficha desde el almacenamiento local cifrado (Modo sin conexión).');
          return;
        }
      }
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [recordId, profile, profile?.uid]);

  useEffect(() => {
    load();
  }, [load]);

  async function requestCorrection() {
    setBusy(true);
    setError('');
    try {
      await api(`/records/${recordId}/corrections`, { method: 'POST', body: { reason } });
      setReason('');
      setMessage('Solicitud enviada a jefatura o coordinación.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function decide(correctionId, decision) {
    setBusy(true);
    setError('');
    try {
      await api(`/records/${recordId}/corrections/${correctionId}`, { method: 'PATCH', body: { decision } });
      setMessage(
        decision === 'approved'
          ? 'Corrección aprobada. El docente puede editar la misma ficha.'
          : 'Solicitud rechazada.'
      );
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleAccident(id) {
    if (openAccident?.id === id) { setOpenAccident(null); return; }
    try { setOpenAccident((await api(`/records/${recordId}/accidents?id=${encodeURIComponent(id)}`)).accident); } catch (e) { setError(e.message); }
  }

  async function printAccidentReport(accident) {
    setError('');
    setMessage('');
    setPrintingAccidentId(accident.id);
    try {
      const codeRef = record?.numero || cleanDisplayCode(record) || recordId;
      const { filename } = await apiDownload(
        `/records/${recordId}/export?accidentId=${encodeURIComponent(accident.id)}`,
        { defaultFilename: `Informe_Accidente_${codeRef}.pdf` }
      );
      setMessage(`Informe de accidente descargado en PDF independiente (${filename}).`);
    } catch (e) {
      setError(e.message || 'No se pudo generar el PDF del informe de accidente.');
    } finally {
      setPrintingAccidentId('');
    }
  }

  async function confirmTalk() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api(`/records/${recordId}`, { method: 'PATCH', body: { talkDone: true } });
      setRecord(current => ({ ...current, ...result.record }));
      setMessage('Charla registrada como realizada.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function closeRecord() {
    setError('');
    setMessage('');
    if (record.type === 'Práctica' && !record.talkTopic?.trim()) {
      setError('Falta el tema de la charla. Agrégalo en "Editar ficha" antes de cerrar.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (record.type === 'Práctica' && !record.talkDone) {
      setError('Primero termina la charla con el botón "Terminar charla".');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setConfirmClose(true);
  }

  async function doClose() {
    setConfirmClose(false);
    setBusy(true);
    try {
      await api(`/records/${recordId}/close`, { method: 'POST', body: {} });
      await load();
      setMessage('Ficha cerrada.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function exportPdf() {
    setError('');
    setMessage('');

    // Offline fallback: si el docente está en terreno sin conexión, se abre la vista de impresión/guardar PDF nativa
    if (!navigator.onLine) {
      setMessage('Modo sin conexión a internet: abriendo diálogo de impresión / guardado en PDF de la ficha.');
      setTimeout(() => window.print(), 200);
      return;
    }

    setPdfBusy(true);
    try {
      const { filename } = await apiDownload(`/records/${recordId}/export`, {
        defaultFilename: `ASAA-${record?.numero || cleanDisplayCode(record) || recordId}.pdf`,
      });
      setMessage(`Ficha descargada exitosamente en formato PDF oficial (${filename}) y registrada en auditoría.`);
    } catch (e) {
      console.warn('Fallo descarga de PDF en servidor, recurriendo a impresión local:', e);
      setMessage('No se pudo conectar con el servidor de PDF. Abriendo vista de impresión del navegador para guardar en PDF.');
      setTimeout(() => window.print(), 200);
    } finally {
      setPdfBusy(false);
    }
  }

  if (loading) return <LoadingScreen />;
  if (error && !record) return <ErrorState error={error} onRetry={load} />;

  const talkDone = Boolean(record.talkDone);
  const people = record.attendance || [];
  const attendanceDone = Boolean(record.attendanceClosedAt) || (people.length > 0 && people.every(a => a.state && a.state !== 'Pendiente'));
  // El docente responsable y los administradores pueden actuar sobre la ficha.
  const canAct = record.ownerUid === profile?.uid || profile?.role === 'admin';
  const isOwner = record.status === 'open' && canAct;
  const isClosed = record.status !== 'open' && record.status !== 'correction_open';
  const practice = record.type === 'Práctica';
  // Pasos en orden: asistencia → charla → cierre. Solo se ve el paso en curso (amarillo); los hechos quedan en verde.
  const showTalk = practice && (attendanceDone || isClosed || !isOwner);
  const showClose = !practice || talkDone || isClosed || !isOwner;
  const editable = canAct && ['open', 'correction_open'].includes(record.status);
  const label =
    {
      open: 'En curso',
      closed: 'Cerrada',
      correction_pending: 'Corrección pendiente',
      correction_open: 'Corrección aprobada',
    }[record.status] || record.status;

  return (
    <>
      <div className="flow-top">
        <Link className="back-link" to="/registros">
          <ArrowLeft size={17} /> Volver a Fichas ASAA
        </Link>
        <span className={`badge ${record.status === 'closed' ? 'success' : 'warning'}`}>
          <i />
          {label}
        </span>
      </div>
      {confirmClose && (
        <div className="callout info-callout confirm-close">
          <span>¿Cerrar la ficha? Después solo se podrá modificar mediante una solicitud de corrección.</span>
          <button className="button small primary" disabled={busy} onClick={doClose}>Sí, cerrar</button>
          <button className="button small secondary" onClick={() => setConfirmClose(false)}>Cancelar</button>
        </div>
      )}
      {error && <div className="form-error inline-error">{error}</div>}
      {message && <div className="form-success">{message}</div>}
      <PageTitle
        eyebrow={record.numero ? `Ficha ${record.numero} · ${cleanDisplayCode(record)}` : cleanDisplayCode(record)}
        title={record.activity}
        subtitle={`${record.section || 'Sin sección'} · ${record.place || 'Sin lugar'} · ${formatDate(record.date)}`}
      />
      <div className="detail-grid">
        <div className="detail-main">
          <div className="detail-card">
            <div className="detail-card-head">
              <div>
                <h2>Resumen de actividad</h2>
                <span>Responsable: {record.docente}</span>
              </div>
              <span className={`type-pill ${record.type === 'Teórica' ? 'theory' : ''}`}>
                {record.type === 'Teórica' ? <BookOpen size={13} /> : <HardHat size={13} />} {record.type}
              </span>
            </div>
            <div className="flow-actions">
              {practice &&
                (attendanceDone || !isOwner ? (
                  <span className={`button flow-btn static ${attendanceDone ? 'done' : 'pending'}`}>
                    <QrCode size={15} /> {attendanceDone ? 'Asistencia tomada' : 'Asistencia pendiente'}
                  </span>
                ) : (
                  <Link className="button flow-btn pending" to={`/registros/${record.id}/asistencia`}>
                    <QrCode size={15} /> Tomar asistencia
                  </Link>
                ))}
              {showTalk &&
                (talkDone || !isOwner ? (
                  <span className={`button flow-btn static ${talkDone ? 'done' : 'pending'}`}>
                    <Check size={15} /> {talkDone ? 'Charla realizada' : 'Charla pendiente'}
                  </span>
                ) : (
                  <button className="button flow-btn pending" disabled={busy} onClick={confirmTalk}>
                    <Check size={15} /> {busy ? 'Guardando…' : 'Terminar charla'}
                  </button>
                ))}
              {showClose &&
                (isClosed ? (
                  <span className="button flow-btn static done">
                    <LockKeyhole size={15} /> Ficha cerrada
                  </span>
                ) : canAct && ['open', 'correction_open'].includes(record.status) && can(profile, 'fichas', 'modificar') ? (
                  <button className="button flow-btn pending" disabled={busy} onClick={closeRecord}>
                    <LockKeyhole size={15} /> Cerrar ficha
                  </button>
                ) : null)}
              <button className="button flow-btn neutral" disabled={busy || pdfBusy} onClick={exportPdf}>
                <Download size={15} /> {pdfBusy ? 'Generando PDF…' : 'Descargar PDF'}
              </button>
              {record.status === 'closed' && canCreateRecords(profile?.role) && (
                <Link className="button flow-btn neutral" to={`/registros/nuevo?copiar=${record.id}`}>
                  <Copy size={15} /> Crear una copia
                </Link>
              )}
            </div>
            <div className="detail-fields">
              <Line label="N.º correlativo" value={record.numero || cleanDisplayCode(record)} />
              <Line label="Área" value={record.specialty} />
              <Line label="Carrera" value={record.career || record.careerCode} />
              <Line label="Fecha" value={formatDate(record.date)} />
              <Line label="Sede" value={record.sede} />
              <Line label="Sala / taller / terreno" value={record.place} />
              <Line label="Nivel técnico" value={record.level} />
              <Line
                label="Nómina (asignatura · sección · período)"
                value={
                  record.subjectCode
                    ? `${record.subjectCode} · ${record.sectionCode || '—'} · ${record.period || '—'}`
                    : ''
                }
              />
              <Line label="Origen" value={record.paper ? 'Transcrita desde papel' : 'Digital'} />
            </div>
          </div>
          {record.type === 'Práctica' && (
            <>
              <div className="detail-card">
                <div className="detail-card-head">
                  <div>
                    <h2>Análisis de seguridad</h2>
                    <span>Riesgos, controles y recursos seleccionados</span>
                  </div>
                  <div className="mini-icon">
                    <ShieldCheck size={18} />
                  </div>
                </div>
                <Tags label="Riesgos asociados" items={record.risks} />
                <Tags label="Medidas de control" items={record.controls} />
                <Tags label="EPP" items={record.ppe} />
                <Tags label="Equipos de apoyo" items={record.equipment} />
                <Tags label="Condiciones ambientales" items={record.environment} />
                <div className="detail-fields">
                  <Line
                    label="Etapas y riesgos/controles"
                    value={(record.stages || [])
                      .map(
                        s =>
                          `${s.description}: riesgos ${(s.risks || []).join(', ')}; controles ${(s.controls || []).join(', ')}`
                      )
                      .join(' | ')}
                  />
                  <Line label="Personal ejecutante" value={(record.executionStaff || []).join(', ')} />
                  <Line label="LOTO" value={record.loto ? 'Sí' : 'No'} />
                  <Line
                    label="FAR / dificultad"
                    value={record.far ? `Sí · Lista ${record.farList || 'por especificar'}` : 'No'}
                  />
                  <Line label="Observaciones" value={record.observations} />
                </div>
              </div>
              <div className="detail-card">
                <div className="detail-card-head">
                  <div>
                    <h2>Charla y toma de conocimiento</h2>
                    <span>{record.talkTopic || 'Sin tema registrado'}</span>
                  </div>
                  <div className="mini-icon">
                    <Users size={18} />
                  </div>
                </div>
                <div className="detail-fields">
                  <Line label="Hora" value={record.talkStart} />
                  <Line label="Duración" value={`${record.talkDuration || '—'} min`} />
                  <Line label="Realizada" value={record.talkDone ? 'Sí' : 'No'} />
                </div>
                <div className="attendee-list">
                  {(record.attendance || []).map((person, i) => (
                    <div className="attendee-row" key={`${person.name}-${i}`}>
                      <div className="avatar student-avatar">
                        {(person.name || '?')
                          .split(' ')
                          .map(v => v[0])
                          .slice(0, 2)
                          .join('')}
                      </div>
                      <strong>
                        {person.name || 'Sin nombre'}
                        {person.matricula && <small> · {person.matricula}</small>}
                        {person.reason && <small className="attendee-note">Motivo: {person.reason}</small>}
                        {person.state === 'Atraso' && (
                          <small className={`attendee-note ${person.individualTalk ? 'ok' : 'warn'}`}>
                            {person.individualTalk
                              ? `Charla individual entregada${person.individualTalkAt ? ` · ${new Date(person.individualTalkAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}` : ''}`
                              : 'Charla individual pendiente'}
                          </small>
                        )}
                      </strong>
                      <span
                        className={`attendance-state ${
                          person.state === 'Presente'
                            ? 'present'
                            : person.state === 'Atraso'
                            ? 'late'
                            : person.state === 'Ausente'
                            ? 'absent'
                            : ''
                        }`}
                      >
                        {person.state}
                      </span>
                      <small>
                        {person.method || 'Registro docente'} {person.time && `· ${String(person.time).slice(0, 16)}`}
                      </small>
                    </div>
                  ))}
                </div>
                {!record.attendance?.length && <div className="no-attendance">No se registraron participantes.</div>}
              </div>
            </>
          )}
        </div>
        <aside className="detail-side">
          <div className="aside-card">
            <div className="aside-icon">
              <LockKeyhole size={18} />
            </div>
            <strong>{label}</strong>
            <p>
              {record.status === 'closed'
                ? 'La edición ordinaria está bloqueada. Si hay un error, solicita una corrección.'
                : 'El estado y las acciones se validan en el servidor.'}
            </p>
            {record.status === 'closed' && canAct && (
              <div className="correction-box">
                <label>
                  Motivo de la corrección
                  <textarea
                    rows="3"
                    maxLength="2000"
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                    placeholder="Describe qué dato se debe corregir"
                  />
                </label>
                <button
                  className="button secondary full"
                  disabled={busy || reason.trim().length < 8}
                  onClick={requestCorrection}
                >
                  Solicitar corrección
                </button>
              </div>
            )}
          </div>
          {editable && (
            <div className="aside-card">
              <div className="aside-icon">
                <Pencil size={18} />
              </div>
              <strong>Editar ficha</strong>
              <p>Modifica los datos de la actividad, la nómina o el análisis de seguridad.</p>
              <Link className="button secondary full" to={`/registros/${record.id}/editar`}>
                <Pencil size={15} /> Editar ficha
              </Link>
            </div>
          )}
          {(accidents.length > 0 || (can(profile, 'accidentes', 'ingresar') && canAct)) && (
            <div className="aside-card">
              <div className="aside-icon">
                <AlertTriangle size={18} />
              </div>
              <strong>Informes de accidente</strong>
              {can(profile, 'accidentes', 'ingresar') && canAct && (
                <Link className="button secondary full" to={`/registros/${record.id}/accidente`}>
                  <AlertTriangle size={15} /> Registrar accidente
                </Link>
              )}
              {!accidents.length && <p>No hay informes de accidente en esta ficha.</p>}
              <div className="accident-list">
                {accidents.map(a => (
                  <div className="accident-item" key={a.id}>
                    <b>{String(a.fechaHora).replace('T', ' ')} · {a.momento}</b>
                    <span>{(a.involucrados || []).map(p => p.nombre).join(', ')}</span>
                    <div className="accident-item-actions">
                      <button className="button small secondary" onClick={() => toggleAccident(a.id)}>
                        {openAccident?.id === a.id ? 'Ocultar' : 'Ver informe'}
                      </button>
                      <button
                        type="button"
                        className="button small primary"
                        disabled={printingAccidentId === a.id}
                        onClick={() => printAccidentReport(a)}
                        title="Descargar / imprimir informe de accidente independiente en PDF"
                      >
                        <Printer size={13} /> {printingAccidentId === a.id ? 'Generando…' : 'Imprimir informe'}
                      </button>
                    </div>
                    {openAccident?.id === a.id && (
                      <div className="accident-item">
                        {(openAccident.involucrados || []).map(p => <span key={p.rut}>{p.nombre} · {p.rut} · {p.tipo}</span>)}
                        <span><b>Descripción:</b> {openAccident.descripcion}</span>
                        {openAccident.causaProbable && <span><b>Causa probable:</b> {openAccident.causaProbable}</span>}
                        <span><b>Medidas:</b> {openAccident.medidas}</span>
                        <span><b>Reportado por:</b> {openAccident.reportadoPor}</span>
                        <div>{(openAccident.fotos || []).map((f, i) => <img key={i} src={f} alt={`Foto ${i + 1}`} />)}</div>
                        {openAccident.firma && <img src={openAccident.firma} alt="Firma" />}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          {corrections.length > 0 && (
            <div className="aside-card">
              <div className="aside-icon muted-icon">
                <History size={18} />
              </div>
              <strong>Solicitudes de corrección</strong>
              <ul className="history-list">
                {corrections.map(c => (
                  <li key={c.id}>
                    <b>{c.status === 'pending' ? 'Pendiente' : c.status === 'approved' ? 'Aprobada' : 'Rechazada'}</b>
                    <span>{c.reason}</span>
                    {canApprove(profile) && c.status === 'pending' && (
                      <div className="decision-buttons">
                        <button disabled={busy} className="button small primary" onClick={() => decide(c.id, 'approved')}>
                          <Check size={13} /> Aprobar
                        </button>
                        <button disabled={busy} className="button small secondary" onClick={() => decide(c.id, 'rejected')}>
                          Rechazar
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="aside-card pale">
            <div className="aside-icon muted-icon">
              <Info size={18} />
            </div>
            <strong>Conservación</strong>
            <p>Las fichas no tienen una acción de borrado. Cada consulta, exportación, cambio y etapa queda registrada.</p>
          </div>
        </aside>
      </div>
    </>
  );
}

function Line({ label, value }) {
  return (
    <div className="review-line">
      <span>{label}</span>
      <strong>{value || '—'}</strong>
    </div>
  );
}

function Tags({ label, items = [] }) {
  return (
    <div className="tag-group">
      <span>{label}</span>
      <div>
        {items.length ? (
          items.map(item => <i key={item}>{item}</i>)
        ) : (
          <small>Sin selección</small>
        )}
      </div>
    </div>
  );
}
