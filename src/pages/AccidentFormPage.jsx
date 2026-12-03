import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, Plus, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { ErrorState, LoadingScreen, PageTitle } from '../components/Feedback.jsx';
import { api } from '../services/api.js';

const MOMENTOS = ['Antes', 'Durante', 'Después'];
const MAX_PHOTOS = 3;
const emptyPerson = () => ({ rut: '', nombre: '', tipo: 'Estudiante' });

// Fecha y hora actuales de Chile en formato "AAAA-MM-DDTHH:mm" (valor de <input type="datetime-local">).
function nowChile() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

// Reduce la foto a ≤1280 px y la recomprime en JPEG hasta que quepa en el límite del servidor.
async function compressPhoto(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  for (const quality of [0.7, 0.55, 0.4, 0.3]) {
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.length <= 240_000) return url;
  }
  throw new Error('La foto es demasiado pesada. Prueba con otra.');
}

function SignaturePad({ onChange }) {
  const ref = useRef(null);
  const drawing = useRef(false);
  const pos = e => {
    const r = ref.current.getBoundingClientRect();
    return [(e.clientX - r.left) * ref.current.width / r.width, (e.clientY - r.top) * ref.current.height / r.height];
  };
  useEffect(() => {
    const c = ref.current.getContext('2d');
    c.lineWidth = 2.5; c.lineCap = 'round'; c.strokeStyle = '#111';
  }, []);
  const down = e => {
    drawing.current = true;
    ref.current.setPointerCapture(e.pointerId);
    const c = ref.current.getContext('2d');
    c.beginPath(); c.moveTo(...pos(e));
  };
  const move = e => {
    if (!drawing.current) return;
    const c = ref.current.getContext('2d');
    c.lineTo(...pos(e)); c.stroke();
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    onChange(ref.current.toDataURL('image/png'));
  };
  const clear = () => {
    ref.current.getContext('2d').clearRect(0, 0, ref.current.width, ref.current.height);
    onChange('');
  };
  return (
    <div className="sign-pad">
      <canvas ref={ref} width="500" height="160" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <button type="button" className="button small secondary" onClick={clear}>Borrar firma</button>
    </div>
  );
}

export default function AccidentFormPage() {
  const { recordId } = useParams();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [record, setRecord] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ momento: 'Durante', fechaHora: nowChile(), descripcion: '', causaProbable: '', medidas: '', reportadoPor: profile?.name || profile?.nombre || '' });
  const [involucrados, setInvolucrados] = useState([emptyPerson()]);
  const [fotos, setFotos] = useState([]);
  const [firma, setFirma] = useState('');
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const load = () => {
    setLoadError('');
    api(`/records/${recordId}`).then(r => setRecord(r.record)).catch(e => setLoadError(e.message));
  };
  useEffect(load, [recordId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function addPhoto(e) {
    const files = [...e.target.files].slice(0, MAX_PHOTOS - fotos.length);
    e.target.value = '';
    setError('');
    try {
      const out = [];
      for (const f of files) out.push(await compressPhoto(f));
      setFotos(current => [...current, ...out].slice(0, MAX_PHOTOS));
    } catch (err) { setError(err.message); }
  }
  const setPerson = (i, k, v) => setInvolucrados(list => list.map((p, j) => (j === i ? { ...p, [k]: v } : p)));

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!firma) { setError('Falta la firma de quien reporta.'); return; }
    setBusy(true);
    try {
      await api(`/records/${recordId}/accidents`, { method: 'POST', body: { ...form, involucrados, fotos, firma } });
      navigate(`/registros/${recordId}`, { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  if (loadError) return <ErrorState error={loadError} onRetry={load} />;
  if (!record) return <LoadingScreen />;

  return (
    <>
      <div className="flow-top">
        <Link className="back-link" to={`/registros/${recordId}`}><ArrowLeft size={17} /> Volver a la ficha</Link>
      </div>
      <PageTitle eyebrow={record.code || record.id} title="Informe de accidente" subtitle={`${record.activity} · ${record.sede || 'Sin sede'} · ${record.place || 'Sin lugar'}`} />
      <form className="accident-form" onSubmit={submit}>
        {error && <div className="form-error inline-error">{error}</div>}
        <fieldset>
          <legend>¿Cuándo ocurrió?</legend>
          <div className="accident-moments">
            {MOMENTOS.map(m => (
              <label key={m}><input type="radio" name="momento" checked={form.momento === m} onChange={() => setForm(f => ({ ...f, momento: m }))} /> {m} de la actividad</label>
            ))}
          </div>
          <label>Fecha y hora del suceso<input type="datetime-local" required value={form.fechaHora} max={nowChile()} onChange={set('fechaHora')} /></label>
        </fieldset>
        <fieldset>
          <legend>Personas afectadas</legend>
          {involucrados.map((p, i) => (
            <div className="accident-person" key={i}>
              <input placeholder="RUT (12345678-5)" value={p.rut} onChange={e => setPerson(i, 'rut', e.target.value)} required />
              <input placeholder="Nombre completo" value={p.nombre} onChange={e => setPerson(i, 'nombre', e.target.value)} required maxLength="150" />
              <select value={p.tipo} onChange={e => setPerson(i, 'tipo', e.target.value)}><option>Estudiante</option><option>Docente</option></select>
              {involucrados.length > 1 && (
                <button type="button" className="button small secondary" aria-label="Quitar persona" onClick={() => setInvolucrados(l => l.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              )}
            </div>
          ))}
          {involucrados.length < 20 && (
            <button type="button" className="button small secondary" onClick={() => setInvolucrados(l => [...l, emptyPerson()])}><Plus size={14} /> Agregar persona</button>
          )}
        </fieldset>
        <fieldset>
          <legend>Detalle</legend>
          <label>Descripción de lo ocurrido<textarea rows="4" required minLength="10" maxLength="3000" value={form.descripcion} onChange={set('descripcion')} /></label>
          <label>Causa probable (opcional)<textarea rows="2" maxLength="1500" value={form.causaProbable} onChange={set('causaProbable')} /></label>
          <label>Medidas inmediatas y derivación<textarea rows="3" required minLength="5" maxLength="2000" value={form.medidas} onChange={set('medidas')} placeholder="Primeros auxilios, aviso a Prevención, traslado, etc." /></label>
        </fieldset>
        <fieldset>
          <legend>Fotos (opcional, hasta {MAX_PHOTOS})</legend>
          <div className="accident-photos">
            {fotos.map((f, i) => (
              <div key={i}><img src={f} alt={`Foto ${i + 1}`} /><button type="button" className="button small secondary" onClick={() => setFotos(l => l.filter((_, j) => j !== i))}>Quitar</button></div>
            ))}
            {fotos.length < MAX_PHOTOS && (
              <label className="button secondary accident-add-photo"><Camera size={15} /> Agregar foto<input type="file" accept="image/*" multiple hidden onChange={addPhoto} /></label>
            )}
          </div>
        </fieldset>
        <fieldset>
          <legend>Reporta</legend>
          <label>Nombre de quien reporta<input required maxLength="150" value={form.reportadoPor} onChange={set('reportadoPor')} /></label>
          <span className="field-hint">Firma con el dedo o el lápiz en el recuadro.</span>
          <SignaturePad onChange={setFirma} />
        </fieldset>
        <div className="title-actions"><button className="button primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar informe'}</button></div>
        <p className="field-hint">El informe no se puede editar después de guardado y se incluye en el PDF oficial de la ficha.</p>
      </form>
    </>
  );
}
