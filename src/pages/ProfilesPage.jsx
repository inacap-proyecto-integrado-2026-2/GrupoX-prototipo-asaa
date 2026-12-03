import { useCallback, useEffect, useState } from 'react';
import { Lock, Plus, Save, Trash2 } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider.jsx';
import { can } from '../lib/permissions.js';
import { ErrorState, LoadingScreen, PageTitle } from '../components/Feedback.jsx';
import { Field } from '../components/RecordFields.jsx';
import { api } from '../services/api.js';

const ACTION_LABELS = { consultar: 'Consultar', ingresar: 'Ingresar', modificar: 'Modificar', eliminar: 'Eliminar' };
const emptyMatrix = (apps, actions) => Object.fromEntries(apps.map(a => [a.key, Object.fromEntries(actions.map(x => [x, false]))]));

// Perfiles y accesos: datos del perfil y matriz de permisos (Consultar / Ingresar / Modificar / Eliminar) por aplicación.
export default function ProfilesPage() {
  const { profile } = useAuth();
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null); // código | 'nuevo'
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const canCreate = can(profile, 'sistema_perfiles', 'ingresar');
  const canEdit = can(profile, 'sistema_perfiles', 'modificar');
  const canDelete = can(profile, 'sistema_perfiles', 'eliminar');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await api('/users?resource=perfiles')); } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  function open(code) {
    setNotice(''); setSelected(code);
    if (code === 'nuevo') { setForm({ cod_perfil: '', nombre: '', descripcion: '', tipo: 'Personalizado', vigente: true, permisos: emptyMatrix(data.apps, data.actions), protegido: false, isNew: true }); return; }
    const p = data.perfiles.find(x => x.cod_perfil === code);
    setForm({ ...p, permisos: JSON.parse(JSON.stringify(p.permisos)), isNew: false });
  }
  const setField = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const setPerm = (app, action, value) => setForm(f => ({ ...f, permisos: { ...f.permisos, [app]: { ...f.permisos[app], [action]: value } } }));

  async function run(fn, success) {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); setNotice(success); await load(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function save(event) {
    event.preventDefault();
    const body = { nombre: form.nombre, descripcion: form.descripcion, permisos: form.permisos, vigente: form.vigente };
    if (form.isNew) {
      await run(async () => { await api('/users?resource=perfiles', { method: 'POST', body: { ...body, cod_perfil: form.cod_perfil } }); setSelected(form.cod_perfil); setForm(f => ({ ...f, isNew: false })); }, 'Perfil creado.');
    } else await run(() => api(`/users?resource=perfiles&id=${encodeURIComponent(form.cod_perfil)}`, { method: 'PATCH', body }), 'Perfil actualizado.');
  }
  const remove = () => {
    if (!window.confirm(`¿Eliminar el perfil "${form.nombre}"? No se puede deshacer.`)) return;
    run(async () => { await api(`/users?resource=perfiles&id=${encodeURIComponent(form.cod_perfil)}`, { method: 'DELETE' }); setSelected(null); setForm(null); }, 'Perfil eliminado.');
  };

  if (loading && !data) return <LoadingScreen />;
  if (!data) return <ErrorState error={error} onRetry={load} />;
  const readOnly = !form || form.protegido || (form.isNew ? !canCreate : !canEdit);

  return <>
    <PageTitle eyebrow="SISTEMA" title="Perfiles y accesos" subtitle="Define qué aplicaciones puede usar cada perfil y qué puede hacer en ellas."
      action={canCreate ? <button className="button primary" disabled={busy} onClick={() => open('nuevo')}><Plus size={16} /> Nuevo perfil</button> : null} />
    {error && <div className="form-error inline-error" role="alert">{error}</div>}
    {notice && <div className="form-success" role="status">{notice}</div>}
    <div className="profiles-layout">
      <section className="table-card profiles-list">
        <div className="user-table-head"><strong>Perfiles</strong><span>{data.perfiles.length}</span></div>
        {data.perfiles.map(p => (
          <button key={p.cod_perfil} className={`profile-item ${selected === p.cod_perfil ? 'active' : ''}`} onClick={() => open(p.cod_perfil)}>
            <strong>{p.nombre}</strong>
            <span>{p.tipo} · {p.usuarios} usuario{p.usuarios === 1 ? '' : 's'}{p.vigente ? '' : ' · dado de baja'}</span>
          </button>
        ))}
      </section>
      {form ? (
        <form className="form-card profile-editor" onSubmit={save}>
          <h2>{form.isNew ? 'Nuevo perfil' : form.nombre}</h2>
          {form.protegido && <div className="callout info-callout"><Lock size={16} /><span>El perfil Administrador siempre tiene acceso total y no se puede modificar, para que el sistema nunca quede sin administración.</span></div>}
          <div className="form-grid">
            {form.isNew && <Field label="Código (minúsculas y guion bajo)" required><input required pattern="[a-z][a-z0-9_]{1,29}" maxLength="30" value={form.cod_perfil} onChange={e => setField('cod_perfil', e.target.value.toLowerCase())} placeholder="ej. laboratorista" /></Field>}
            <Field label="Nombre" required><input required minLength="2" maxLength="100" disabled={readOnly} value={form.nombre} onChange={e => setField('nombre', e.target.value)} /></Field>
            <Field label="Descripción"><input maxLength="300" disabled={readOnly} value={form.descripcion} onChange={e => setField('descripcion', e.target.value)} /></Field>
            <Field label="Tipo"><input disabled value={form.tipo} /></Field>
            <label className="master-check"><input type="checkbox" disabled={readOnly} checked={form.vigente} onChange={e => setField('vigente', e.target.checked)} /> Vigente (si se da de baja, sus usuarios pierden el acceso)</label>
          </div>
          <div className="master-scroll">
            <table className="master-table permission-matrix">
              <thead><tr><th>Aplicación</th>{data.actions.map(a => <th key={a}>{ACTION_LABELS[a]}</th>)}</tr></thead>
              <tbody>
                {data.apps.map(app => (
                  <tr key={app.key}>
                    <td><strong>{app.nombre}</strong><br /><small>{app.descripcion}</small></td>
                    {data.actions.map(action => (
                      <td key={action}><input type="checkbox" aria-label={`${app.nombre}: ${ACTION_LABELS[action]}`} disabled={readOnly} checked={Boolean(form.permisos[app.key]?.[action])} onChange={e => setPerm(app.key, action, e.target.checked)} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="master-form-actions">
            {!form.isNew && canDelete && !form.protegido && form.tipo === 'Personalizado' && <button type="button" className="button secondary" disabled={busy} onClick={remove}><Trash2 size={15} /> Eliminar</button>}
            {!readOnly && <button className="button primary" disabled={busy}><Save size={15} /> {busy ? 'Guardando…' : 'Guardar perfil'}</button>}
          </div>
        </form>
      ) : <section className="form-card profile-editor"><p className="muted">Selecciona un perfil para ver y editar su matriz de permisos.</p></section>}
    </div>
  </>;
}
