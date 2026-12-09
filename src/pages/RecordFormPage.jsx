import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Clock3, Info, Plus, ShieldCheck, Users } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { ErrorState, LoadingScreen, PageTitle } from '../components/Feedback.jsx';
import {
  CheckGroup,
  Field,
  Toggle,
  riskOptions,
  ppeOptions,
  equipmentOptions,
  environmentOptions,
  controlOptions,
} from '../components/RecordFields.jsx';
import { api } from '../services/api.js';
import NominaFields from '../components/NominaFields.jsx';
import StagesEditor from '../components/StagesEditor.jsx';
import { useOffline } from '../lib/OfflineContext.jsx';
import { TEMPLATE_FIELDS, mergeOptions, useFichaCatalog } from '../lib/fichaCatalog.js';
import { getOfflineRecords, queueOfflineMutation } from '../lib/offlineStore.js';
import { can } from '../lib/permissions.js';

const today = () => new Date().toISOString().slice(0, 10);
const nowTimeChile = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${p.hour}:${p.minute}`;
};
const newRecord = profile => ({
  type: 'Práctica',
  activity: '',
  specialty: 'Electricidad y Electrónica',
  career: '',
  date: today(),
  sede: 'San Pedro de la Paz',
  docente: profile?.name || profile?.email || '',
  section: '',
  subjectCode: '',
  sectionCode: '',
  period: '',
  sedeCode: '',
  areaCode: '',
  careerCode: '',
  levelCode: '',
  jornadaCode: '',
  activityCode: '',
  templateCode: '',
  place: '',
  roomCode: '',
  level: 'Intermedio',
  equipment: [],
  ppe: [],
  environment: [],
  controls: [],
  risks: [],
  stages: [],
  executionStaff: [],
  observations: '',
  far: false,
  farList: '',
  talkTopic: '',
  talkStart: nowTimeChile(),
  talkDuration: '5',
  talkDone: false,
  loto: false,
  paper: false,
  attendance: [],
});
const stepsPractice = ['Actividad', 'Seguridad', 'Charla y asistencia', 'Revisión'];
const stepsTheory = ['Actividad', 'Revisión'];

const LATE_TOLERANCE_MINUTES = 15; // igual que server/attendance.js

export default function RecordFormPage() {
  const { recordId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { isOnline, refreshStatus } = useOffline();
  const [draft, setDraft] = useState(() => ({
    ...newRecord(profile),
    ...(params.get('tipo') === 'teorica' ? { type: 'Teórica' } : {}),
  }));
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(Boolean(recordId));
  const [error, setError] = useState('');
  const [copyError, setCopyError] = useState(''); // solo si falla cargar la ficha a copiar
  // Evita guardar dos veces: tras dejar la ficha en la cola offline la página tarda 1,3 s en salir.
  const savingRef = useRef(false);
  const queuedRef = useRef(false);
  const [notice, setNotice] = useState('');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [customPlace, setCustomPlace] = useState(false);
  const [newActForm, setNewActForm] = useState(null); // { cod_act, nom_act }
  const [extraActTypes, setExtraActTypes] = useState([]);
  const steps = draft.type === 'Teórica' ? stepsTheory : stepsPractice;
  const currentStep = steps[step];

  const load = useCallback(async () => {
    if (!recordId) return;
    setLoading(true);
    setError('');
    try {
      const result = await api(`/records/${recordId}`);
      setRecord(result.record);
      setDraft(result.record);
    } catch (e) {
      if (e.code === 'network_offline' || !navigator.onLine) {
        const cachedList = await getOfflineRecords(profile?.uid);
        const cached = cachedList.find(r => r.id === recordId);
        if (cached) {
          setRecord(cached);
          setDraft(cached);
          setNotice('Ficha cargada desde almacenamiento local cifrado (Modo taller).');
          return;
        }
      }
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [recordId, profile?.uid]);

  useEffect(() => {
    load();
  }, [load]);

  // "Crear una copia": precarga una ficha nueva a partir de una existente (/registros/nuevo?copiar=ID).
  const copyFrom = recordId ? null : params.get('copiar');
  useEffect(() => {
    if (!copyFrom) return;
    let active = true;
    setLoading(true);
    api(`/records/${copyFrom}`)
      .then(({ record: source }) => {
        if (!active) return;
        const keep = ['type', 'activity', 'specialty', 'career', 'sede', 'sedeCode', 'areaCode', 'careerCode', 'levelCode', 'jornadaCode', 'activityCode', 'templateCode', 'section', 'subjectCode', 'sectionCode', 'period', 'place', 'roomCode', 'level',
          'equipment', 'ppe', 'environment', 'controls', 'risks', 'stages', 'executionStaff', 'observations', 'far', 'farList',
          'talkTopic', 'talkDuration', 'loto'];
        const copied = Object.fromEntries(keep.filter(k => source[k] !== undefined).map(k => [k, source[k]]));
        setDraft({
          ...newRecord(profile),
          ...copied,
          talkStart: nowTimeChile(),
          attendance: (source.attendance || []).map(a => ({ name: a.name, rut: a.rut, matricula: a.matricula, state: 'Pendiente', method: 'Registro docente', time: '' })),
        });
        setNotice(`Ficha precargada como copia de ${source.code || 'la ficha original'}. Revisa fecha y datos antes de guardar.`);
      })
      .catch(e => active && setCopyError(e.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [copyFrom, profile]);

  // Precarga la nómina de la sección elegida en el paso 1 como asistencia "Pendiente".
  const rosterKey =
    draft.type === 'Práctica' && draft.subjectCode && draft.sectionCode && draft.period
      ? [draft.subjectCode, draft.sectionCode, draft.period].join('|')
      : '';
  const lastRosterKey = useRef(null);
  const [rosterNote, setRosterNote] = useState(null);

  useEffect(() => {
    if (loading) return;
    const previous = lastRosterKey.current;
    lastRosterKey.current = rosterKey;
    if (previous === rosterKey) return;

    // Al cambiar de sección se quitan los estudiantes de la nómina anterior que siguen pendientes; lo marcado o agregado a mano se conserva.
    if (previous) {
      setDraft(current => ({
        ...current,
        attendance: (current.attendance || []).filter(
          a => !(a.matricula && a.state === 'Pendiente' && a.method !== 'QR')
        ),
      }));
    }
    if (!rosterKey) {
      setRosterNote(null);
      return;
    }
    let active = true;
    const [subject, section, period] = rosterKey.split('|');
    setRosterNote({ text: 'Cargando nómina de la sección…' });

    api(
      `/imports?subject=${encodeURIComponent(subject)}&section=${encodeURIComponent(
        section
      )}&period=${encodeURIComponent(period)}`
    )
      .then(({ students }) => {
        if (!active) return;
        setDraft(current => {
          const attendance = [...(current.attendance || [])];
          const known = new Set(attendance.map(a => a.matricula).filter(Boolean));
          const fresh = students
            .filter(s => !known.has(s.matricula))
            .map(s => ({
              name: s.name,
              rut: s.rut,
              matricula: s.matricula,
              state: 'Pendiente',
              method: 'Registro docente',
              time: '',
            }));
          return { ...current, attendance: [...attendance, ...fresh] };
        });
        setRosterNote({ text: `Nómina precargada: ${students.length} estudiantes.` });
      })
      .catch(e => {
        if (!active) return;
        setRosterNote({ error: true, text: `No se pudo precargar la nómina: ${e.message}` });
      });

    return () => {
      active = false;
    };
  }, [rosterKey, loading]);

  const { catalog, failed: catalogFailed } = useFichaCatalog();
  const activityTypes = [...(catalog?.activityTypes || []), ...extraActTypes];
  const roomOptions = (catalog?.salas || []).filter(r => !draft.sedeCode || r.sedeCode === draft.sedeCode);
  const typeTemplates = (catalog?.templates || []).filter(t => t.activityCode === draft.activityCode);
  const template = (catalog?.templates || []).find(t => t.code === draft.templateCode);
  const suggested = useRef({ ppe: [], equipment: [], environment: [], controls: [] });
  const canCreateMaster = can(profile, 'mantenedores', 'ingresar');

  // Ficha nueva: con catálogo cargado se parte sin sede/área por defecto, y se propone el área y carrera del usuario si es una sola.
  const catalogApplied = useRef(false);
  useEffect(() => {
    if (!catalog?.subjects?.length || recordId || catalogApplied.current) return;
    catalogApplied.current = true;
    const myCareers = (profile?.especialidades || []).map(c => catalog.careers?.find(x => x.code === c)).filter(Boolean);
    const singleCareer = myCareers.length === 1 ? myCareers[0] : null;
    const myAreas = [...new Set(myCareers.map(c => c.areaCode).filter(Boolean))];
    const area = myAreas.length === 1 ? catalog.areas.find(a => a.code === myAreas[0]) : null;
    const sede = area ? catalog.sedes.find(x => x.code === area.sedeCode) : null;
    setDraft(current => (current.areaCode || current.sedeCode ? current : {
      ...current,
      sede: sede?.name || '',
      sedeCode: sede?.code || '',
      specialty: area?.name || '',
      areaCode: area?.code || '',
      careerCode: singleCareer?.code || '',
      career: singleCareer?.name || '',
    }));
  }, [catalog, recordId, profile]);

  // Sugiere (premarca) los ítems de la plantilla; quita las sugerencias de la plantilla anterior y respeta lo marcado a mano.
  function applyTemplate(picked) {
    const next = { ...draft, templateCode: picked?.code || '' };
    for (const field of Object.values(TEMPLATE_FIELDS)) {
      const added = (picked?.items || []).filter(i => TEMPLATE_FIELDS[i.categoria] === field && i.marcado).map(i => i.item);
      next[field] = [...new Set([...(draft[field] || []).filter(v => !suggested.current[field].includes(v)), ...added])];
      suggested.current[field] = added;
    }
    setDraft(next);
  }
  function chooseActivityType(code) {
    const prevType = activityTypes.find(t => t.code === draft.activityCode);
    const pickedType = activityTypes.find(t => t.code === code);
    const templates = (catalog?.templates || []).filter(t => t.activityCode === code);
    // Con una sola plantilla para el tipo, se aplica de inmediato.
    const only = templates.length === 1 ? templates[0] : null;
    const shouldSyncTitle = pickedType && (!draft.activity.trim() || (prevType && draft.activity === prevType.name));
    const nextActivity = shouldSyncTitle ? pickedType.name : draft.activity;
    const next = {
      ...draft,
      activityCode: code,
      templateCode: '',
      activity: nextActivity,
      talkTopic: shouldSyncTitle && (!draft.talkTopic || draft.talkTopic === draft.activity) ? nextActivity : draft.talkTopic,
    };
    for (const field of Object.values(TEMPLATE_FIELDS)) {
      next[field] = (draft[field] || []).filter(v => !suggested.current[field].includes(v));
      suggested.current[field] = [];
    }
    if (only) {
      for (const field of Object.values(TEMPLATE_FIELDS)) {
        const added = only.items.filter(i => TEMPLATE_FIELDS[i.categoria] === field && i.marcado).map(i => i.item);
        next[field] = [...new Set([...next[field], ...added])];
        suggested.current[field] = added;
      }
      next.templateCode = only.code;
    }
    setDraft(next);
  }

  async function createQuickActivityType() {
    if (!newActForm?.cod_act?.trim() || !newActForm?.nom_act?.trim()) return;
    setBusy(true);
    setError('');
    try {
      const code = newActForm.cod_act.trim().toUpperCase().replace(/\s+/g, '_');
      const name = newActForm.nom_act.trim();
      await api('/mantenedores?resource=tipos_actividad', { method: 'POST', body: { cod_act: code, nom_act: name } });
      setExtraActTypes(list => [...list, { code, name }]);
      setDraft(current => ({
        ...current,
        activityCode: code,
        activity: current.activity.trim() || name,
        talkTopic: current.talkTopic?.trim() || current.activity.trim() || name,
      }));
      setNewActForm(null);
      setNotice(`Tipo de actividad «${name}» creado y seleccionado.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function handlePlaceSelect(value) {
    if (value === '__otro__') {
      setCustomPlace(true);
      setDraft(current => ({ ...current, roomCode: '', place: '' }));
      return;
    }
    setCustomPlace(false);
    if (value === 'Terreno' || value === '') {
      setDraft(current => ({ ...current, roomCode: '', place: value }));
      return;
    }
    const found = roomOptions.find(r => r.name === value || r.code === value);
    setDraft(current => ({ ...current, roomCode: found?.code || '', place: found?.name || value }));
  }

  const update = (key, value) => setDraft(current => {
    const next = { ...current, [key]: value };
    // El tema de la charla acompaña al nombre de la actividad mientras el docente no lo haya cambiado a mano.
    if (key === 'activity' && (!current.talkTopic || current.talkTopic === current.activity)) next.talkTopic = value;
    return next;
  });
  // Hora desde la que una marca manual se sugiere como atraso (inicio de la charla + tolerancia, hora local).
  const lateAfter = /^\d{4}-\d{2}-\d{2}$/.test(draft.date || '') && /^\d{1,2}:\d{2}$/.test(draft.talkStart || '')
    ? new Date(`${draft.date}T${draft.talkStart.padStart(5, '0')}`).getTime() + LATE_TOLERANCE_MINUTES * 60_000
    : null;
  const toggle = (key, value) =>
    update(key, draft[key].includes(value) ? draft[key].filter(item => item !== value) : [...draft[key], value]);

  async function submit() {
    if (savingRef.current || queuedRef.current) return;
    setError('');
    setNotice('');
    if (!draft.activity.trim() || !draft.docente.trim() || !draft.place.trim()) {
      setStep(0);
      setError('Completa actividad, docente responsable y lugar.');
      return;
    }
    savingRef.current = true;
    setBusy(true);

    // Save offline immediately if no network
    if (!navigator.onLine) {
      try {
        await queueOfflineMutation(profile?.uid, {
          type: recordId ? 'update' : 'create',
          recordId,
          payload: draft,
          baseRecord: record,
        });
        queuedRef.current = true; // el botón queda deshabilitado hasta salir de la página
        await refreshStatus();
        setNotice(
          'Ficha guardada localmente de forma cifrada (Modo taller). Se sincronizará automáticamente al detectar red.'
        );
        setTimeout(() => navigate('/registros'), 1300);
      } catch (err) {
        setError(err.message);
        setBusy(false);
      } finally {
        savingRef.current = false;
      }
      return;
    }

    try {
      let result;
      if (recordId) result = await api(`/records/${recordId}`, { method: 'PATCH', body: draft });
      else result = await api('/records', { method: 'POST', body: draft });
      const saved = result.record;
      setRecord(saved);
      navigate(`/registros/${saved.id}`);
    } catch (e) {
      if (e.code === 'network_offline') {
        try {
          await queueOfflineMutation(profile?.uid, {
            type: recordId ? 'update' : 'create',
            recordId,
            payload: draft,
            baseRecord: record,
          });
          queuedRef.current = true;
          await refreshStatus();
          setNotice('Red interrumpida: Ficha guardada localmente de forma cifrada. Se sincronizará al reconectar.');
          setTimeout(() => navigate('/registros'), 1300);
          return;
        } catch (queueErr) {
          setError(queueErr.message);
          return;
        }
      }
      setError(e.message);
    } finally {
      savingRef.current = false;
      if (!queuedRef.current) setBusy(false);
    }
  }

  // Al cambiar de paso la pantalla vuelve arriba para llenar el formulario desde el inicio.
  useEffect(() => { window.scrollTo({ top: 0 }); }, [step]);
  // Los errores se muestran arriba: en el celular se sube para que se vean.
  useEffect(() => { if (error) window.scrollTo({ top: 0, behavior: 'smooth' }); }, [error]);

  function next() {
    if (step === 0 && (!draft.activity.trim() || !draft.docente.trim() || !draft.place.trim())) {
      setError('Completa los campos obligatorios antes de continuar.');
      return;
    }
    setError('');
    setStep(v => Math.min(v + 1, steps.length - 1));
  }

  if (loading) return <LoadingScreen />;
  if (copyError && !recordId) return <ErrorState error={copyError} />;
  if (recordId && !record && error) return <ErrorState error={error} onRetry={load} />;

  return (
    <>
      <div className="flow-top">
        <Link className="back-link" to={recordId ? `/registros/${recordId}` : '/registros'}>
          <ArrowLeft size={17} /> Volver
        </Link>
        <span className="draft-label">
          <i /> {isOnline ? 'Guardado al enviar' : 'Modo taller (Cifrado local)'}
        </span>
      </div>
      <PageTitle
        eyebrow={recordId ? 'EDITAR FICHA' : 'NUEVO REGISTRO'}
        title={recordId ? 'Editar actividad' : 'Preparar actividad'}
        subtitle={
          draft.type === 'Práctica'
            ? 'Completa el análisis de seguridad y registra la charla.'
            : 'Registra la clase sin ficha ASAA ni charla.'
        }
      />
      {error && (
        <div className="form-error inline-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="form-success" role="status">
          {notice}
        </div>
      )}
      <div className="flow-layout">
        <div className="flow-main">
          <div className="stepper">
            {steps.map((name, i) => (
              <button
                key={name}
                className={`step-item ${i === step ? 'current' : i < step ? 'done' : ''}`}
                onClick={() => i <= step && setStep(i)}
              >
                <span className="step-number">{i < step ? <Check size={14} /> : i + 1}</span>
                <span>{name}</span>
                {i < steps.length - 1 && <i className="step-line" />}
              </button>
            ))}
          </div>

          {currentStep === 'Actividad' && (
            <section className="form-card">
              <CardHeading
                icon={ShieldCheck}
                title="Datos de la actividad"
                subtitle="Identifica la clase, el lugar y al docente responsable."
              />
              <div className="type-switch">
                <button
                  type="button"
                  className={draft.type === 'Práctica' ? 'selected' : ''}
                  onClick={() => update('type', 'Práctica')}
                >
                  <ShieldCheck size={17} /> Práctica
                </button>
                <button
                  type="button"
                  className={draft.type === 'Teórica' ? 'selected' : ''}
                  onClick={() => update('type', 'Teórica')}
                >
                  <Users size={17} /> Teórica
                </button>
              </div>
              <div className="form-grid">
                <Field label="Trabajo o actividad" required>
                  <input
                    maxLength="500"
                    value={draft.activity}
                    onChange={e => update('activity', e.target.value)}
                    placeholder="Ej. Medición de circuitos de control"
                  />
                </Field>
                {(activityTypes.length > 0 || canCreateMaster) && draft.type === 'Práctica' && (
                  <>
                    <Field label="Tipo de actividad práctica">
                      <select value={draft.activityCode || ''} onChange={e => chooseActivityType(e.target.value)}>
                        <option value="">Selecciona el tipo de actividad</option>
                        {activityTypes.map(t => <option key={t.code} value={t.code}>{t.name}</option>)}
                      </select>
                      {canCreateMaster && !newActForm && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => setNewActForm({ cod_act: '', nom_act: draft.activity || '' })}
                        >
                          <Plus size={13} /> Crear nuevo tipo de actividad
                        </button>
                      )}
                    </Field>
                    <Field label="Plantilla de seguridad">
                      <select value={draft.templateCode || ''} disabled={!draft.activityCode} onChange={e => applyTemplate(typeTemplates.find(t => t.code === e.target.value))}>
                        <option value="">{!draft.activityCode ? 'Elige primero el tipo de actividad' : typeTemplates.length ? 'Sin plantilla' : 'No hay plantillas para este tipo'}</option>
                        {typeTemplates.map(t => <option key={t.code} value={t.code}>{t.name}</option>)}
                      </select>
                    </Field>
                    {newActForm && (
                      <div className="stage-editor" style={{ gridColumn: '1 / -1' }}>
                        <div className="stage-editor-title">Nuevo tipo de actividad práctica</div>
                        <div className="form-grid">
                          <Field label="Código" required>
                            <input
                              maxLength="40"
                              value={newActForm.cod_act}
                              onChange={e => setNewActForm(v => ({ ...v, cod_act: e.target.value }))}
                              placeholder="Ej. SOLD_ARCO"
                            />
                          </Field>
                          <Field label="Nombre del tipo de actividad" required>
                            <input
                              maxLength="200"
                              value={newActForm.nom_act}
                              onChange={e => setNewActForm(v => ({ ...v, nom_act: e.target.value }))}
                              placeholder="Ej. Soldadura al arco"
                            />
                          </Field>
                        </div>
                        <div className="stage-editor-actions">
                          <button type="button" className="button small secondary" onClick={() => setNewActForm(null)}>Cancelar</button>
                          <button
                            type="button"
                            className="button small primary"
                            disabled={busy || !newActForm.cod_act.trim() || !newActForm.nom_act.trim()}
                            onClick={createQuickActivityType}
                          >
                            <Check size={14} /> Crear actividad
                          </button>
                        </div>
                      </div>
                    )}
                    {template && <p className="nomina-hint">Al elegir la plantilla se marcan como sugeridos los EPP, equipos, condiciones y medidas del paso Seguridad. Puedes ajustarlos.</p>}
                  </>
                )}
                <Field label="Fecha" required>
                  <input type="date" value={draft.date} onChange={e => update('date', e.target.value)} />
                </Field>
                <Field label="Docente responsable" required>
                  <input maxLength="200" value={draft.docente} readOnly={!recordId} title={!recordId ? 'Se completa con tu usuario' : undefined} onChange={e => update('docente', e.target.value)} />
                </Field>
                <NominaFields draft={draft} setDraft={setDraft} catalog={catalog} failed={catalogFailed} profile={profile} />
                <Field label="Sala / taller / laboratorio / terreno" required>
                  <select
                    value={customPlace ? '__otro__' : draft.place || ''}
                    onChange={e => handlePlaceSelect(e.target.value)}
                  >
                    <option value="">Selecciona sala, taller o terreno…</option>
                    {roomOptions.map(r => (
                      <option key={r.code} value={r.name}>
                        {r.name} ({r.code})
                      </option>
                    ))}
                    <option value="Terreno">Terreno</option>
                    {!customPlace && draft.place && draft.place !== 'Terreno' && !roomOptions.some(r => r.name === draft.place) && (
                      <option value={draft.place}>{draft.place}</option>
                    )}
                    <option value="__otro__">Otra sala / lugar (escribir)…</option>
                  </select>
                  {customPlace && (
                    <input
                      maxLength="200"
                      value={draft.place}
                      onChange={e => update('place', e.target.value)}
                      placeholder="Escribe la sala, taller o lugar específico"
                    />
                  )}
                </Field>
                <Field label="Nivel técnico de la actividad">
                  <select value={draft.level} onChange={e => update('level', e.target.value)}>
                    <option>Inicial</option>
                    <option>Intermedio</option>
                    <option>Avanzado</option>
                  </select>
                </Field>
                <label className="check-line paper-toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.paper)}
                    onChange={e => update('paper', e.target.checked)}
                  />
                  <span>Transcrita desde papel</span>
                </label>
              </div>
            </section>
          )}

          {currentStep === 'Seguridad' && (
            <section className="form-card">
              <CardHeading
                icon={ShieldCheck}
                title="Revisión de seguridad"
                subtitle="Selecciona recursos, condiciones y riesgos que correspondan."
              />
              {template && <div className="callout info-callout"><Info size={16} /><span>Sugerencias de la plantilla «{template.name}» aplicadas. Revisa y ajusta lo que corresponda.</span></div>}
              <CheckGroup
                title="Equipos de apoyo"
                options={mergeOptions(equipmentOptions, template, 'equipment', draft.equipment)}
                values={draft.equipment}
                onToggle={v => toggle('equipment', v)}
              />
              <CheckGroup
                title="Equipo de protección personal (EPP)"
                options={mergeOptions(ppeOptions, template, 'ppe', draft.ppe)}
                values={draft.ppe}
                onToggle={v => toggle('ppe', v)}
              />
              <CheckGroup
                title="Condiciones ambientales"
                options={mergeOptions(environmentOptions, template, 'environment', draft.environment)}
                values={draft.environment}
                onToggle={v => toggle('environment', v)}
              />
              <CheckGroup
                title="Riesgos asociados"
                options={riskOptions}
                values={draft.risks}
                onToggle={v => toggle('risks', v)}
              />
              <CheckGroup
                title="Medidas de control propuestas"
                options={mergeOptions(controlOptions, template, 'controls', draft.controls)}
                values={draft.controls}
                onToggle={v => toggle('controls', v)}
              />
              <div className="divider" />
              <div className="toggle-row">
                <div>
                  <strong>Bloqueo y etiquetado (LOTO)</strong>
                  <span>Indica si corresponde para esta actividad.</span>
                </div>
                <Toggle checked={Boolean(draft.loto)} onChange={v => update('loto', v)} />
              </div>
              <Field label="Observaciones de seguridad">
                <textarea
                  rows="3"
                  maxLength="4000"
                  value={draft.observations || ''}
                  onChange={e => update('observations', e.target.value)}
                  placeholder="Condiciones particulares del lugar o tarea"
                />
              </Field>
              <StagesEditor
                stages={draft.stages}
                setStages={fn => setDraft(current => ({ ...current, stages: fn(current.stages || []) }))}
                riskOptions={riskOptions}
                controlOptions={controlOptions}
              />
              <div className="stage-header staff-header">
                <div>
                  <strong>Personal ejecutante</strong>
                  <span>Registra las personas que participan en la ejecución.</span>
                </div>
                <button
                  type="button"
                  className="button small secondary"
                  onClick={() => update('executionStaff', [...(draft.executionStaff || []), ''])}
                >
                  <Plus size={15} /> Agregar persona
                </button>
              </div>
              {(draft.executionStaff || []).map((person, i) => (
                <div className="stage-input" key={i}>
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  <input
                    maxLength="200"
                    value={person}
                    onChange={e =>
                      update(
                        'executionStaff',
                        draft.executionStaff.map((v, j) => (j === i ? e.target.value : v))
                      )
                    }
                    placeholder="Nombre de quien ejecuta"
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => update('executionStaff', draft.executionStaff.filter((_, j) => j !== i))}
                    aria-label="Eliminar persona"
                  >
                    ×
                  </button>
                </div>
              ))}
              <div className="signature-note">
                <Info size={15} /> Las firmas manuscritas y la firma digital avanzada no se capturan en esta versión.
              </div>
              <div className="toggle-row far-row">
                <div>
                  <strong>¿Hay estudiantes con dificultad para el trabajo (FAR)?</strong>
                  <span>El acceso a estos datos queda restringido por servidor.</span>
                </div>
                <Toggle checked={Boolean(draft.far)} onChange={v => update('far', v)} />
              </div>
              {draft.far && (
                <Field label="Número(s) de lista">
                  <input
                    maxLength="200"
                    value={draft.farList || ''}
                    onChange={e => update('farList', e.target.value)}
                    placeholder="Ej. 4, 12"
                  />
                </Field>
              )}
            </section>
          )}

          {currentStep === 'Charla y asistencia' && (
            <section className="form-card">
              <CardHeading
                icon={Users}
                title="Charla y toma de conocimiento"
                subtitle="Registra la charla y agrega a las personas de la nómina."
              />
              <Field label="Tema de la charla de seguridad" required>
                <input
                  maxLength="500"
                  value={draft.talkTopic || ''}
                  onChange={e => update('talkTopic', e.target.value)}
                  placeholder="Ej. Riesgos eléctricos y uso de instrumentos"
                />
              </Field>
              <div className="form-grid two-col">
                <Field label="Hora de inicio">
                  <input type="time" value={draft.talkStart || ''} onChange={e => update('talkStart', e.target.value)} />
                </Field>
                <Field label="Duración (minutos)">
                  <input
                    type="number"
                    min="1"
                    max="480"
                    value={draft.talkDuration || ''}
                    onChange={e => update('talkDuration', e.target.value)}
                  />
                </Field>
              </div>
              <div className="roster-header">
                <div>
                  <strong>Nómina de estudiantes</strong>
                  <span>Los datos se envían cifrados a la API bajo sesión autenticada.</span>
                </div>
                <button
                  type="button"
                  className="button small secondary"
                  onClick={() =>
                    update('attendance', [...(draft.attendance || []), { name: '', state: 'Pendiente', method: '', time: '' }])
                  }
                >
                  <Plus size={15} /> Agregar persona
                </button>
              </div>
              {rosterNote && (
                <div className={rosterNote.error ? 'form-error' : 'form-success'} role="status">
                  {rosterNote.text}
                </div>
              )}
              <div className="roster">
                {(draft.attendance || []).map((student, i) => (
                  <div className="student-item" key={student.matricula || `manual-${i}`}>
                  <div className="student-row">
                    {student.rut || student.matricula ? (
                      <span className="student-mat">{student.rut || student.matricula}</span>
                    ) : (
                      <input
                        className="student-rut-input"
                        maxLength="12"
                        aria-label="RUT del estudiante"
                        placeholder="RUT"
                        value={student.rut || ''}
                        onChange={e =>
                          update(
                            'attendance',
                            draft.attendance.map((a, j) => (j === i ? { ...a, rut: e.target.value } : a))
                          )
                        }
                      />
                    )}
                    <input
                      className="student-name-input"
                      maxLength="200"
                      aria-label="Nombre del estudiante"
                      placeholder="Nombre del estudiante"
                      value={student.name}
                      onChange={e =>
                        update(
                          'attendance',
                          draft.attendance.map((a, j) => (j === i ? { ...a, name: e.target.value } : a))
                        )
                      }
                    />
                    <select
                      aria-label={`Estado de asistencia ${i + 1}`}
                      value={student.state}
                      onChange={e =>
                        update(
                          'attendance',
                          draft.attendance.map((a, j) =>
                            j === i
                              ? // Una marca real por QR conserva su método y hora; el "Ausente" que dejó el cierre del QR pasa a registro manual.
                                a.method === 'QR' && a.state !== 'Ausente'
                                ? { ...a, state: e.target.value }
                                : { ...a, state: e.target.value, method: 'Registro docente', time: new Date().toISOString() }
                              : a
                          )
                        )
                      }
                    >
                      <option>Pendiente</option>
                      <option>Presente</option>
                      <option>Atraso</option>
                      <option>Ausente</option>
                    </select>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => update('attendance', draft.attendance.filter((_, j) => i !== j))}
                      aria-label="Quitar persona"
                    >
                      ×
                    </button>
                  </div>
                  {(student.state !== 'Pendiente' && student.method !== 'QR') || student.state === 'Atraso' ? (
                    <div className="student-extra">
                      {student.state === 'Presente' && student.method !== 'QR' && lateAfter && Date.parse(student.time) > lateAfter && (
                        <div className="late-suggest">
                          <Clock3 size={13} />
                          <span>Marcado después de las {new Date(lateAfter).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })} (inicio de la charla + {LATE_TOLERANCE_MINUTES} min).</span>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => update('attendance', draft.attendance.map((a, j) => (j === i ? { ...a, state: 'Atraso' } : a)))}
                          >
                            Marcar como atraso
                          </button>
                        </div>
                      )}
                      {student.state !== 'Pendiente' && student.method !== 'QR' && (
                        <input
                          maxLength="300"
                          aria-label={`Motivo del registro manual de ${student.name || 'estudiante'}`}
                          placeholder="Motivo del registro manual (ej. sin teléfono)"
                          value={student.reason || ''}
                          onChange={e =>
                            update('attendance', draft.attendance.map((a, j) => (j === i ? { ...a, reason: e.target.value } : a)))
                          }
                        />
                      )}
                      {student.state === 'Atraso' && (
                        <label className="check-line individual-talk">
                          <input
                            type="checkbox"
                            checked={Boolean(student.individualTalk)}
                            onChange={e =>
                              update(
                                'attendance',
                                draft.attendance.map((a, j) => {
                                  if (j !== i) return a;
                                  if (!e.target.checked) { const { individualTalkAt, ...rest } = a; return { ...rest, individualTalk: false }; }
                                  return { ...a, individualTalk: true, individualTalkAt: new Date().toISOString() };
                                })
                              )
                            }
                          />
                          <span>Charla individual entregada</span>
                        </label>
                      )}
                    </div>
                  ) : null}
                  </div>
                ))}
              </div>
              <div className="late-note">
                <Clock3 size={16} />
                <span>
                  El atraso sobre 15 minutos debe registrarse y requiere charla individual bajo supervisión docente.
                </span>
              </div>
              <div className="demo-warning">
                <Info size={15} /> Para la asistencia con QR, guarda la ficha con el código de asignatura, sección y período, y usa “Tomar asistencia” desde el detalle de la ficha, donde también terminas la charla y cierras la ficha. Aquí puedes ajustar estados (por ejemplo, Atraso o Ausente).
              </div>
            </section>
          )}

          {currentStep === 'Revisión' && <Review draft={draft} />}

          <div className="flow-footer">
            <Link className="button secondary" to={recordId ? `/registros/${recordId}` : '/registros'}>
              {step === 0 ? 'Cancelar' : 'Salir'}
            </Link>
            <span>Los cambios se guardan en Firebase al enviar el formulario.</span>
            {step < steps.length - 1 ? (
              <button type="button" className="button primary" onClick={next}>
                Continuar <ArrowRight size={16} />
              </button>
            ) : (
              <div className="footer-actions">
                <button type="button" className="button primary" disabled={busy} onClick={submit}>
                  <Check size={17} /> {busy ? 'Guardando…' : 'Guardar ficha'}
                </button>
              </div>
            )}
          </div>
        </div>
        <aside className="flow-aside">
          <div className="aside-card">
            <div className="aside-icon">
              <ShieldCheck size={18} />
            </div>
            <strong>Preparación de la ficha</strong>
            <p>Completa cada sección y revisa antes de guardar. El cierre se hace desde el detalle de la ficha.</p>
            <ul>
              {steps.map((name, i) => (
                <li key={name} className={step >= i ? 'checked' : ''}>
                  <span>{step > i ? <Check size={12} /> : i + 1}</span>
                  {name}
                </li>
              ))}
            </ul>
          </div>
          <div className="aside-card pale">
            <div className="aside-icon muted-icon">
              <Info size={18} />
            </div>
            <strong>Importante</strong>
            <p>El cierre del registro no reemplaza la autorización para iniciar un trabajo.</p>
          </div>
        </aside>
      </div>
    </>
  );
}

function CardHeading({ icon: Icon, title, subtitle }) {
  return (
    <div className="card-heading">
      <div className="quick-icon">
        <Icon size={19} />
      </div>
      <div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

function Review({ draft }) {
  return (
    <section className="form-card">
      <CardHeading
        icon={Check}
        title="Revisar y guardar"
        subtitle="Verifica los datos de actividad antes de guardar."
      />
      <div className="review-section">
        <div className="review-head">
          <strong>Actividad</strong>
          <span>{draft.type}</span>
        </div>
        <Line label="Trabajo" value={draft.activity} />
        <Line label="Fecha" value={draft.date} />
        <Line label="Sede" value={draft.sede} />
        <Line label="Área" value={draft.specialty} />
        <Line label="Carrera" value={draft.career || draft.careerCode} />
        <Line label="Responsable" value={draft.docente} />
        <Line label="Asignatura / sección" value={draft.section} />
        <Line label="Sala / taller / terreno" value={draft.place} />
      </div>
      {draft.type === 'Práctica' && (
        <>
          <div className="review-section">
            <div className="review-head">
              <strong>Seguridad</strong>
            </div>
            <Line label="Equipos" value={(draft.equipment || []).join(', ')} />
            <Line label="EPP" value={(draft.ppe || []).join(', ')} />
            <Line label="Condiciones" value={(draft.environment || []).join(', ')} />
            <Line label="Riesgos" value={(draft.risks || []).join(', ')} />
            <Line label="Controles" value={(draft.controls || []).join(', ')} />
            <Line
              label="Etapas y asociaciones"
              value={(draft.stages || [])
                .filter(stage => stage.description?.trim())
                .map(
                  stage =>
                    `${stage.description || 'Etapa'}: riesgos ${stage.risks?.join(', ') || '—'}; controles ${
                      stage.controls?.join(', ') || '—'
                    }`
                )
                .join(' | ')}
            />
            <Line
              label="Personal ejecutante"
              value={(draft.executionStaff || []).filter(Boolean).join(', ')}
            />
            <Line label="FAR" value={draft.far ? `Sí · Lista ${draft.farList || 'por indicar'}` : 'No'} />
          </div>
          <div className="review-section">
            <div className="review-head">
              <strong>Charla y participación</strong>
            </div>
            <Line label="Tema" value={draft.talkTopic} />
            <Line label="Hora de inicio" value={draft.talkStart} />
            <Line label="Personas registradas" value={(draft.attendance || []).length} />
          </div>
        </>
      )}
    </section>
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
