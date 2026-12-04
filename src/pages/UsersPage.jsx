import { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound, Mail, Pencil, Plus, Search, Upload, UserRound, UserX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { can } from '../lib/permissions.js';
import { ErrorState, LoadingScreen, PageTitle, EmptyState } from '../components/Feedback.jsx';
import { Field } from '../components/RecordFields.jsx';
import { api } from '../services/api.js';

const blank = { name: '', email: '', rut: '', role: 'docente', especialidades: [], vigenteHasta: '' };

export default function UsersPage() {
  const { profile, resetPassword } = useAuth();
  const [data, setData] = useState({ users: [], careers: [], profiles: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null); // { uid|null, ...campos }
  const [query, setQuery] = useState('');
  const canCreate = can(profile, 'sistema_usuarios', 'ingresar');
  const canEdit = can(profile, 'sistema_usuarios', 'modificar');
  const canImport = can(profile, 'importacion');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await api('/users')); } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const profileName = code => data.profiles.find(p => p.code === code)?.name || code;
  const norm = value => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const trimmedQuery = query.trim();
  const filteredUsers = useMemo(() => {
    const q = norm(trimmedQuery);
    if (!q) return data.users;
    return data.users.filter(u => norm(u.name).includes(q) || norm(u.email).includes(q));
  }, [data.users, trimmedQuery]);
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const toggleCareer = code => set('especialidades', form.especialidades.includes(code) ? form.especialidades.filter(c => c !== code) : [...form.especialidades, code]);

  async function run(fn, success) {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); if (success) setNotice(success); await load(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function save(event) {
    event.preventDefault();
    const { uid, ...fields } = form;
    if (uid) return run(async () => { await api(`/users/${uid}`, { method: 'PATCH', body: fields }); setForm(null); }, 'Cuenta actualizada.');
    return run(async () => {
      const result = await api('/users', { method: 'POST', body: fields });
      await resetPassword(result.user.email);
      setForm(null);
    }, 'Cuenta creada. Firebase envió al correo las instrucciones para definir la contraseña.');
  }
  const toggle = user => run(() => api(`/users/${user.uid}`, { method: 'PATCH', body: { active: !user.active } }), user.active ? 'Cuenta desactivada.' : 'Cuenta reactivada.');
  const sendReset = user => run(() => resetPassword(user.email), `Se envió a ${user.email} un correo para restablecer la contraseña.`);

  if (loading && !data.users.length) return <LoadingScreen />;
  if (error && !data.users.length) return <ErrorState error={error} onRetry={load} />;

  return <>
    <PageTitle eyebrow="SISTEMA" title="Usuarios del sistema" subtitle="Cuentas, perfil asignado, especialidades y vigencia. Los estudiantes no son usuarios: solo existen en la nómina."
      action={(canImport || canCreate) ? (
        <div className="title-actions">
          {canImport && (
            <Link className="button secondary" to="/importacion?tipo=usuarios">
              <Upload size={16} /> Carga masiva de usuarios
            </Link>
          )}
          {canCreate && (
            <button className="button primary" disabled={Boolean(form)} onClick={() => { setNotice(''); setForm({ uid: null, ...blank }); }}>
              <Plus size={16} /> Nueva cuenta
            </button>
          )}
        </div>
      ) : null} />
    {error && <div className="form-error inline-error" role="alert">{error}</div>}
    {notice && <div className="form-success" role="status">{notice}</div>}
    {form && (
      <form className="form-card master-form" onSubmit={save}>
        <h2>{form.uid ? 'Editar cuenta' : 'Crear cuenta'}</h2>
        <div className="form-grid">
          <Field label="Nombre" required><input required minLength="2" maxLength="150" value={form.name} onChange={e => set('name', e.target.value)} /></Field>
          <Field label="Correo electrónico" required><input required type="email" disabled={Boolean(form.uid)} value={form.email} onChange={e => set('email', e.target.value)} /></Field>
          <Field label="RUT"><input maxLength="12" value={form.rut} onChange={e => set('rut', e.target.value)} placeholder="12.345.678-5" /></Field>
          <Field label="Perfil" required>
            <select required value={form.role} onChange={e => set('role', e.target.value)}>
              {data.profiles.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}
              {!data.profiles.some(p => p.code === form.role) && <option value={form.role}>{form.role} (no vigente)</option>}
            </select>
          </Field>
          <Field label="Vigente hasta (opcional)"><input type="date" value={form.vigenteHasta} onChange={e => set('vigenteHasta', e.target.value)} /></Field>
        </div>
        <fieldset className="user-careers">
          <legend>Especialidades / carreras (puede pertenecer a varias)</legend>
          {data.careers.length ? data.careers.map(c => (
            <label key={c.code} className="master-check"><input type="checkbox" checked={form.especialidades.includes(c.code)} onChange={() => toggleCareer(c.code)} /> {c.name} <small>({c.code})</small></label>
          )) : <span className="muted">Aún no hay carreras. Impórtalas o créalas en Mantenedores.</span>}
        </fieldset>
        {!form.uid && <p className="muted">La persona recibirá un correo para definir su contraseña; no se guardan claves en el sistema.</p>}
        <div className="master-form-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => setForm(null)}>Cancelar</button>
          <button className="button primary" disabled={busy}><Mail size={16} /> {busy ? 'Guardando…' : form.uid ? 'Guardar cambios' : 'Crear y enviar acceso'}</button>
        </div>
      </form>
    )}
    <div className="filter-bar">
      <div className="search-box">
        <Search size={17} />
        <input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Buscar por nombre o correo electrónico…"
          aria-label="Buscar usuario por nombre o correo electrónico"
        />
      </div>
      {trimmedQuery && (
        <button type="button" className="button secondary filter-button" onClick={() => setQuery('')}>
          Limpiar
        </button>
      )}
    </div>
    <section className="table-card user-table">
      <div className="user-table-head">
        <strong>Cuentas</strong>
        <span>{trimmedQuery ? `${filteredUsers.length} de ${data.users.length} usuarios` : `${data.users.length} usuarios`}</span>
      </div>
      {filteredUsers.map(user => (
        <div className="user-row" key={user.uid}>
          <div className="avatar user-avatar"><UserRound size={16} /></div>
          <div className="user-row-main">
            <strong>{user.name || 'Sin nombre'}</strong>
            <span>{user.email}{user.rut ? ` · ${user.rut}` : ''}</span>
            <span>{profileName(user.role)}{user.especialidades?.length ? ` · ${user.especialidades.join(', ')}` : ''}{user.vigenteHasta ? ` · vigente hasta ${user.vigenteHasta}` : ''}</span>
          </div>
          <span className={`user-status ${user.active ? 'active' : 'inactive'}`}>{user.active ? 'Activo' : 'Desactivado'}</span>
          {canEdit && (
            <div className="user-row-actions">
              <button disabled={busy} className="icon-btn" title="Editar" onClick={() => { setNotice(''); setForm({ uid: user.uid, name: user.name || '', email: user.email, rut: user.rut || '', role: user.role, especialidades: user.especialidades || [], vigenteHasta: user.vigenteHasta || '' }); }}><Pencil size={16} /></button>
              <button disabled={busy} className="icon-btn" title="Restablecer contraseña (envía correo)" onClick={() => sendReset(user)}><KeyRound size={16} /></button>
              <button disabled={busy} className="icon-btn" title={user.active ? 'Desactivar cuenta' : 'Reactivar / desbloquear cuenta'} onClick={() => toggle(user)}>{user.active ? <UserX size={16} /> : <UserRound size={16} />}</button>
            </div>
          )}
        </div>
      ))}
      {!filteredUsers.length && (
        <EmptyState
          title={data.users.length ? 'Sin coincidencias' : 'Sin cuentas registradas'}
          text={data.users.length ? 'Ningún usuario coincide con ese nombre o correo.' : 'Crea una cuenta para empezar.'}
        />
      )}
    </section>
  </>;
}
