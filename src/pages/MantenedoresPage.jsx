import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { EmptyState, ErrorState, LoadingScreen, PageTitle } from '../components/Feedback.jsx';
import { Field } from '../components/RecordFields.jsx';
import { api } from '../services/api.js';

const CATEGORIES = ['EPP', 'Equipo de apoyo', 'Condición ambiental', 'Medida de control'];
const emptyFor = fields => Object.fromEntries(fields.map(f => [f.key, f.type === 'items' ? [] : '']));

function ItemsEditor({ value, onChange }) {
  const setItem = (i, patch) => onChange(value.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  return (
    <div className="master-items">
      {value.map((it, i) => (
        <div className="master-item-row" key={i}>
          <select aria-label="Categoría" value={it.categoria} onChange={e => setItem(i, { categoria: e.target.value })}>
            {CATEGORIES.map(c => <option key={c}>{c}</option>)}
          </select>
          <input aria-label="Ítem" maxLength="200" value={it.item} onChange={e => setItem(i, { item: e.target.value })} placeholder="Ej. Guantes dieléctricos" />
          <label className="master-check"><input type="checkbox" checked={Boolean(it.marcado)} onChange={e => setItem(i, { marcado: e.target.checked })} /> Sugerido</label>
          <button type="button" className="icon-btn" title="Quitar ítem" onClick={() => onChange(value.filter((_, j) => j !== i))}><X size={15} /></button>
        </div>
      ))}
      <button type="button" className="button secondary" onClick={() => onChange([...value, { categoria: CATEGORIES[0], item: '', marcado: true }])}>
        <Plus size={15} /> Agregar ítem
      </button>
    </div>
  );
}

export default function MantenedoresPage() {
  const [resources, setResources] = useState([]);
  const [current, setCurrent] = useState('sedes');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null); // { id|null, values }

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (!resources.length) setResources((await api('/mantenedores')).resources);
      setData(await api(`/mantenedores?resource=${current}`));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [current, resources.length]);

  useEffect(() => { load(); }, [load]);

  const choose = key => { setCurrent(key); setEditing(null); setNotice(''); };
  const fields = data?.resource.fields || [];
  const columns = fields.filter(f => f.type !== 'items');
  const optionLabel = (field, value) => data.refOptions[field.ref]?.find(o => o.value === value)?.label || value;

  async function save(event) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      if (editing.id) await api(`/mantenedores?resource=${current}&id=${encodeURIComponent(editing.id)}`, { method: 'PATCH', body: editing.values });
      else await api(`/mantenedores?resource=${current}`, { method: 'POST', body: editing.values });
      setNotice(editing.id ? 'Registro actualizado.' : 'Registro creado.');
      setEditing(null);
      await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  async function remove(item) {
    if (!window.confirm('¿Eliminar este registro? No se puede deshacer.')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`/mantenedores?resource=${current}&id=${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      setNotice('Registro eliminado.');
      await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  const setValue = (key, value) => setEditing(cur => ({ ...cur, values: { ...cur.values, [key]: value } }));
  const isIdField = key => Boolean(editing?.id) && data.resource.id.includes(key);

  return (
    <>
      <PageTitle eyebrow="SISTEMA" title="Mantenedores" subtitle="Administra las tablas maestras del modelo académico y de seguridad." />
      <div className="master-tabs" role="tablist">
        {resources.map(r => (
          <button key={r.key} role="tab" aria-selected={r.key === current} className={`master-tab ${r.key === current ? 'active' : ''}`} onClick={() => choose(r.key)}>{r.label}</button>
        ))}
      </div>
      {error && <div className="form-error inline-error" role="alert">{error}</div>}
      {notice && <div className="form-success" role="status">{notice}</div>}
      {loading && !data ? <LoadingScreen /> : !data ? <ErrorState error={error} onRetry={load} /> : (
        <>
          {editing && (
            <form className="form-card master-form" onSubmit={save}>
              <h2>{editing.id ? 'Editar' : 'Nuevo'} · {data.resource.label}</h2>
              <div className="form-grid">
                {fields.map(f => (
                  <Field key={f.key} label={f.label} required={f.type !== 'items' && !f.optional}>
                    {f.type === 'items' ? <ItemsEditor value={editing.values.items} onChange={v => setValue('items', v)} />
                      : f.type === 'select' || f.type === 'ref' ? (
                        <select required disabled={isIdField(f.key)} value={editing.values[f.key]} onChange={e => setValue(f.key, e.target.value)}>
                          <option value="">Selecciona…</option>
                          {(f.type === 'select' ? f.options : data.refOptions[f.ref]).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      ) : <input required={!f.optional} maxLength="200" disabled={isIdField(f.key)} value={editing.values[f.key]} onChange={e => setValue(f.key, e.target.value)} />}
                  </Field>
                ))}
              </div>
              {editing.id && <p className="muted">Para cambiar un código, elimina el registro y créalo de nuevo.</p>}
              <div className="master-form-actions">
                <button type="button" className="button secondary" disabled={busy} onClick={() => setEditing(null)}>Cancelar</button>
                <button className="button primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
              </div>
            </form>
          )}
          <section className="table-card">
            <div className="user-table-head">
              <strong>{data.resource.label}</strong>
              <span>{data.items.length} registros</span>
              <button className="button primary" disabled={busy || Boolean(editing)} onClick={() => { setNotice(''); setEditing({ id: null, values: emptyFor(fields) }); }}><Plus size={15} /> Nuevo</button>
            </div>
            {data.items.length === 0 ? <EmptyState title="Sin registros" text="Crea el primero con el botón Nuevo." /> : (
              <div className="master-scroll">
                <table className="master-table">
                  <thead><tr>{columns.map(f => <th key={f.key}>{f.label}</th>)}{fields.some(f => f.type === 'items') && <th>Ítems</th>}<th /></tr></thead>
                  <tbody>
                    {data.items.map(item => (
                      <tr key={item.id}>
                        {columns.map(f => <td key={f.key}>{f.type === 'ref' ? optionLabel(f, item[f.key]) : item[f.key]}</td>)}
                        {fields.some(f => f.type === 'items') && <td>{item.items?.length || 0}</td>}
                        <td className="master-actions">
                          <button className="icon-btn" title="Editar" disabled={busy} onClick={() => { setNotice(''); setEditing({ id: item.id, values: { ...emptyFor(fields), ...item } }); }}><Pencil size={15} /></button>
                          <button className="icon-btn" title="Eliminar" disabled={busy} onClick={() => remove(item)}><Trash2 size={15} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
