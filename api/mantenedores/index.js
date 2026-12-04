import { requirePermission, requireUser } from '../../server/auth.js';
import { audit } from '../../server/audit.js';
import { httpError, methodNotAllowed, publicError, setNoStore } from '../../server/firebaseAdmin.js';
import { MASTERS, docId, labelOf, masterIds, sanitizeMaster } from '../../server/masters.js';

const meta = key => ({ key, label: MASTERS[key].label, id: MASTERS[key].id, fields: MASTERS[key].fields });
const stripAudit = data => { const { createdAt, createdBy, updatedAt, updatedBy, ...rest } = data; return rest; };

// Comprueba que cada referencia (sede, área, carrera…) exista antes de guardar.
async function assertRefs(db, resource, data) {
  const refs = MASTERS[resource].fields.filter(f => f.type === 'ref');
  const snaps = await Promise.all(refs.map(f => db.collection(f.ref).doc(encodeURIComponent(data[f.key])).get()));
  const missing = refs.filter((_, i) => !snaps[i].exists);
  if (missing.length) throw httpError(400, `No existe: ${missing.map(f => `${f.label} "${data[f.key]}"`).join(', ')}.`);
}

// Impide borrar un registro que otros mantenedores todavía referencian.
async function assertNotReferenced(db, resource, code) {
  for (const [other, def] of Object.entries(MASTERS)) {
    for (const field of def.fields.filter(f => f.type === 'ref' && f.ref === resource)) {
      const used = await db.collection(other).where(field.key, '==', code).limit(1).get();
      if (!used.empty) throw httpError(409, `No se puede eliminar: está en uso en ${def.label} (${field.label}).`);
    }
  }
}

async function fichaCatalog(db) {
  const read = async name => (await db.collection(name).limit(2000).get()).docs.map(d => d.data());
  const [sedes, areas, careers, jornadas, salas, types, templates] = await Promise.all(['sedes', 'areas', 'carreras', 'jornadas', 'salas', 'tipos_actividad', 'plantillas'].map(read));
  const byName = (a, b) => a.name.localeCompare(b.name, 'es', { numeric: true });
  return {
    sedes: sedes.map(s => ({ code: s.cod_sede, name: s.nombre })).sort(byName),
    areas: areas.map(a => ({ code: a.cod_area, name: a.nombre_area, sedeCode: a.cod_sede })).sort(byName),
    careers: careers.map(c => ({ code: c.cod_carrera, name: c.nombre_carrera, areaCode: c.cod_area })).sort(byName),
    jornadas: jornadas.map(j => ({ code: j.cod_jornada, name: j.nombre_jornada })).sort(byName),
    salas: salas.map(s => ({ code: s.cod_sala, name: s.nombre_sala, sedeCode: s.cod_sede })).sort(byName),
    activityTypes: types.map(t => ({ code: t.cod_act, name: t.nom_act })).sort(byName),
    // Las plantillas dependen solo del tipo de actividad: no se filtran por área, para no ocultarlas a ninguna especialidad.
    templates: templates.map(t => ({ code: t.cod_plantilla, name: t.nom_plantilla, activityCode: t.cod_act, items: t.items || [] })).sort(byName),
  };
}

export default async function handler(req, res) {
  setNoStore(res);
  try {
    const user = await requireUser(req);
    const { resource, id } = req.query;
    // Catálogo de solo lectura para armar la ficha: lo ven quienes pueden crear fichas.
    if (req.method === 'GET' && req.query.catalog === 'ficha') {
      requirePermission(user, 'fichas', 'ingresar');
      return res.status(200).json(await fichaCatalog(user.db));
    }
    const action = { GET: 'consultar', POST: 'ingresar', PATCH: 'modificar', DELETE: 'eliminar' }[req.method];
    if (!action) return methodNotAllowed(res, ['GET', 'POST', 'PATCH', 'DELETE']);
    requirePermission(user, 'mantenedores', action);
    if (req.method === 'GET' && !resource) return res.status(200).json({ resources: masterIds.map(meta) });
    if (!MASTERS[resource]) throw httpError(404, 'Mantenedor no encontrado.');
    const { db, FieldValue } = user;
    const collection = db.collection(resource);

    if (req.method === 'GET') {
      const refKeys = [...new Set(MASTERS[resource].fields.filter(f => f.type === 'ref').map(f => f.ref))];
      const [snap, ...refSnaps] = await Promise.all([collection.limit(2000).get(), ...refKeys.map(k => db.collection(k).limit(2000).get())]);
      const items = snap.docs.map(d => ({ id: d.id, ...stripAudit(d.data()) }));
      const sortKey = MASTERS[resource].id[0];
      items.sort((a, b) => String(a[sortKey]).localeCompare(String(b[sortKey]), 'es', { numeric: true }));
      const refOptions = Object.fromEntries(refKeys.map((k, i) => [k, refSnaps[i].docs
        .map(d => ({ value: d.data()[MASTERS[k].id[0]], label: labelOf(k, d.data()) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es', { numeric: true }))]));
      return res.status(200).json({ resource: meta(resource), items, refOptions });
    }

    if (req.method === 'POST') {
      const data = sanitizeMaster(resource, req.body);
      await assertRefs(db, resource, data);
      const ref = collection.doc(docId(resource, data));
      if ((await ref.get()).exists) throw httpError(409, 'Ya existe un registro con ese código.');
      await ref.create({ ...data, createdAt: FieldValue.serverTimestamp(), createdBy: user.uid });
      await audit(db, FieldValue, { actor: user, action: `master.${resource}.create`, context: { id: ref.id } });
      return res.status(201).json({ item: { id: ref.id, ...data } });
    }

    if (req.method === 'PATCH' || req.method === 'DELETE') {
      if (typeof id !== 'string' || !id || id.length > 300) throw httpError(400, 'Indica el registro.');
      const ref = collection.doc(id);
      const snap = await ref.get();
      if (!snap.exists) throw httpError(404, 'No se encontró el registro.');
      if (req.method === 'DELETE') {
        await assertNotReferenced(db, resource, snap.data()[MASTERS[resource].id[0]]);
        await ref.delete();
        await audit(db, FieldValue, { actor: user, action: `master.${resource}.delete`, context: { id } });
        return res.status(200).json({ deleted: id });
      }
      // Los campos que forman el ID no se modifican: para cambiar un código se elimina y se crea de nuevo.
      const data = sanitizeMaster(resource, { ...stripAudit(snap.data()), ...req.body, ...Object.fromEntries(MASTERS[resource].id.map(k => [k, snap.data()[k]])) });
      await assertRefs(db, resource, data);
      await ref.update({ ...data, updatedAt: FieldValue.serverTimestamp(), updatedBy: user.uid });
      await audit(db, FieldValue, { actor: user, action: `master.${resource}.update`, context: { id } });
      return res.status(200).json({ item: { id, ...data } });
    }
    return methodNotAllowed(res, ['GET', 'POST', 'PATCH', 'DELETE']);
  } catch (error) { return publicError(res, error); }
}
