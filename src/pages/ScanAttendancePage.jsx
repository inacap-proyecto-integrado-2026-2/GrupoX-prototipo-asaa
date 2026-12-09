import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CameraOff, ScanLine } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorState, LoadingScreen, PageTitle } from '../components/Feedback.jsx';
import { api } from '../services/api.js';
import { extractRun } from '../lib/rut.js';

const REPEAT_MS = 4000; // el mismo QR no se vuelve a enviar mientras sigue frente a la cámara

// Toma de asistencia: el docente escanea con la cámara el QR de la cédula o credencial digital del estudiante.
export default function ScanAttendancePage() {
  const { recordId } = useParams();
  const navigate = useNavigate();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(null); // { tone: 'ok' | 'warn' | 'error', text }
  const [pending, setPending] = useState(null); // persona escaneada que no está en la nómina
  const [camera, setCamera] = useState('starting'); // starting | on | error
  const [cameraError, setCameraError] = useState('');
  const [manualRut, setManualRut] = useState('');
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const busyRef = useRef(false);
  const lastRef = useRef({ value: '', at: 0 });
  const handleCodeRef = useRef(() => {});

  const load = useCallback(async () => {
    setError('');
    try { setRecord((await api(`/records/${recordId}`)).record); } catch (e) { setError(e.message); }
  }, [recordId]);
  useEffect(() => { load(); }, [load]);

  const submit = useCallback(async payload => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const result = await api(`/records/${recordId}/attendance`, { method: 'POST', body: payload });
      setRecord(current => ({ ...current, attendance: result.attendance }));
      if (result.status === 'not_in_roster') { setPending(p => (p?.rut === result.rut ? p : { rut: result.rut, name: result.name || '' })); /* no borra el nombre que se está escribiendo */ setFeedback({ tone: 'warn', text: `${result.rut} no está en la nómina de esta ficha.` }); return; }
      setPending(null);
      if (result.status === 'already') setFeedback({ tone: 'warn', text: `${result.name} ya estaba registrado (${result.state}).` });
      else { setFeedback({ tone: 'ok', text: `${result.name}: ${result.state}` }); navigator.vibrate?.(80); }
    } catch (e) {
      setFeedback({ tone: 'error', text: e.message });
    } finally { busyRef.current = false; }
  }, [recordId]);

  handleCodeRef.current = raw => {
    const now = Date.now();
    // Mientras el mismo QR siga frente a la cámara se ignora (el plazo se renueva en cada lectura).
    if (raw === lastRef.current.value && now - lastRef.current.at < REPEAT_MS) { lastRef.current.at = now; return; }
    if (busyRef.current) return; // se reintenta en el próximo fotograma
    lastRef.current = { value: raw, at: now };
    const run = extractRun(raw);
    // Sin RUN reconocible se prueba como código de credencial digital; el contenido del QR no se guarda ni se muestra.
    submit(run ? { rut: run } : { codigo: raw.slice(0, 200) });
  };

  // La cámara arranca cuando la ficha ya cargó: antes el <video> todavía no existe en pantalla.
  const ready = Boolean(record);
  useEffect(() => {
    if (!ready) return undefined;
    let stream; let frame; let stopped = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara. Escribe el RUT a mano.');
        // El QR de la cédula es pequeño y muy denso: se pide mayor resolución a la cámara y no se reduce la imagen.
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }
        const video = videoRef.current;
        if (!video) throw new Error('No se pudo mostrar la cámara. Recarga la página.');
        video.srcObject = stream;
        await video.play();
        // Enfoque continuo cuando el dispositivo lo permite (si no, se ignora).
        try { await stream.getVideoTracks()[0]?.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch { /* sin control de enfoque */ }
        // Detector nativo del navegador (Chrome/Android/Edge): lee QR densos mucho mejor que jsQR. Respaldo: jsQR.
        let detector = null;
        if ('BarcodeDetector' in window) {
          try {
            const formats = await window.BarcodeDetector.getSupportedFormats();
            if (formats.includes('qr_code')) detector = new window.BarcodeDetector({ formats: ['qr_code'] });
          } catch { detector = null; }
        }
        const jsQR = detector ? null : (await import('jsqr')).default;
        setCamera('on');
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        let last = 0; let reading = false;
        const tick = async time => {
          if (stopped) return;
          frame = requestAnimationFrame(tick);
          if (reading || time - last < 150 || video.readyState < 2 || !video.videoWidth) return;
          last = time; reading = true;
          try {
            if (detector) {
              const codes = await detector.detect(video);
              if (codes[0]?.rawValue) handleCodeRef.current(codes[0].rawValue);
            } else {
              const scale = Math.min(1, 1280 / video.videoWidth);
              canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
              context.drawImage(video, 0, 0, canvas.width, canvas.height);
              const image = context.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' });
              if (code?.data) handleCodeRef.current(code.data);
            }
          } catch { /* un fotograma ilegible no detiene el escaneo */ } finally { reading = false; }
        };
        frame = requestAnimationFrame(tick);
      } catch (e) {
        if (stopped) return;
        setCamera('error');
        setCameraError(e?.name === 'NotAllowedError' ? 'No diste permiso para usar la cámara. Actívalo en el navegador o escribe el RUT a mano.' : e?.message || 'No se pudo iniciar la cámara.');
      }
    })();
    return () => { stopped = true; cancelAnimationFrame(frame); stream?.getTracks().forEach(t => t.stop()); };
  }, [ready]);

  if (error && !record) return <ErrorState error={error} onRetry={load} />;
  if (!record) return <LoadingScreen />;
  const people = record.attendance || [];
  const count = state => people.filter(p => p.state === state).length;
  const editable = ['open', 'correction_open'].includes(record.status);
  async function endAttendance() {
    setEnding(true);
    try {
      await api(`/records/${recordId}/attendance`, { method: 'POST', body: { close: true } });
      navigate(`/registros/${recordId}`, { replace: true });
    } catch (e) { setFeedback({ tone: 'error', text: e.message }); setConfirmEnd(false); } finally { setEnding(false); }
  }

  return <>
    <div className="flow-top"><Link className="back-link" to={`/registros/${recordId}`}><ArrowLeft size={17} /> Volver a la ficha</Link></div>
    <PageTitle eyebrow={record.code || recordId} title="Asistencia con QR" subtitle="Escanea el QR de la cédula de identidad o de la credencial digital INACAP de cada estudiante." />
    {!editable && <div className="form-error inline-error">Esta ficha ya no admite asistencia. Pide una corrección si hay que cambiarla.</div>}
    <div className="scan-layout">
      <section className="scan-card">
        <div className="scan-video">
          <video ref={videoRef} playsInline muted aria-label="Vista de la cámara" />
          <canvas ref={canvasRef} hidden />
          {camera === 'starting' && <div className="scan-overlay"><ScanLine size={22} /> Iniciando cámara…</div>}
          {camera === 'error' && <div className="scan-overlay"><CameraOff size={22} /> {cameraError}</div>}
          {camera === 'on' && <div className="scan-frame" aria-hidden />}
        </div>
        {camera === 'on' && <p className="muted" style={{ margin: '6px 0' }}>Acerca el QR del carnet (reverso) a unos 15–20 cm, con buena luz y sin reflejos. Si no lo lee, escribe el RUT abajo.</p>}
        {feedback && <div className={`scan-feedback ${feedback.tone}`} role="status">{feedback.text}</div>}
        {pending && editable && (
          <form className="scan-pending" onSubmit={e => { e.preventDefault(); submit({ rut: pending.rut, add: true, name: pending.name }); }}>
            <strong>{pending.rut}</strong>
            <input required maxLength="200" placeholder="Nombre de la persona" value={pending.name} onChange={e => setPending(p => ({ ...p, name: e.target.value }))} />
            <button className="button primary">Agregar a la asistencia</button>
            <button type="button" className="button secondary" onClick={() => setPending(null)}>Cancelar</button>
          </form>
        )}
        {editable && (confirmEnd ? (
          <div className="scan-pending">
            <strong>¿Cerrar la asistencia? Los {count('Pendiente')} pendientes quedarán ausentes.</strong>
            <button className="button primary" disabled={ending} onClick={endAttendance}>{ending ? 'Cerrando…' : 'Sí, cerrar asistencia'}</button>
            <button className="button secondary" disabled={ending} onClick={() => setConfirmEnd(false)}>Seguir escaneando</button>
          </div>
        ) : (
          <button className="button primary" onClick={() => setConfirmEnd(true)}>Cerrar asistencia</button>
        ))}
        <form className="scan-manual" onSubmit={e => { e.preventDefault(); if (!manualRut.trim()) return; if (busyRef.current) { setFeedback({ tone: 'warn', text: 'Espera un momento y vuelve a marcar.' }); return; } submit({ rut: manualRut.trim() }); setManualRut(''); }}>
          <input aria-label="RUT" value={manualRut} onChange={e => setManualRut(e.target.value)} placeholder="¿No escanea? Escribe el RUT: 12.345.678-5" disabled={!editable} />
          <button className="button secondary" disabled={!editable || !manualRut.trim()}>Marcar</button>
        </form>
      </section>
      <section className="table-card scan-list">
        <div className="user-table-head"><strong>Nómina</strong><span>{count('Presente')} presentes · {count('Atraso')} atrasos · {count('Pendiente')} pendientes</span></div>
        {people.map((p, i) => (
          <div className="scan-person" key={`${p.rut || p.matricula || 'p'}-${i}`}>
            <div><strong>{p.name || 'Sin nombre'}</strong><span>{p.rut || p.matricula || 'sin RUT'}</span></div>
            <span className={`scan-state ${p.state.toLowerCase()}`}>{p.state}</span>
          </div>
        ))}
        {!people.length && <p className="muted" style={{ padding: 14 }}>La ficha no tiene nómina. Escanea a los estudiantes para agregarlos.</p>}
      </section>
    </div>
  </>;
}
