import { activeProfileCodes, requirePermission, requireUser, validId } from '../../server/auth.js';
import { audit } from '../../server/audit.js';
import { httpError, methodNotAllowed, publicError, setNoStore } from '../../server/firebaseAdmin.js';
import { ACTIONS, APPS, DEFAULT_PROFILES, PROFILE_CODE, PROTECTED_PROFILE, effectivePermissions, normalizePermissions } from '../../server/permissions.js';
import { normalizeRut } from '../../server/rut.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (value, min, max, label) => {
  const v = typeof value === 'string' ? value.trim() : '';
  if (v.length < min || v.length > max) throw httpError(400, `${label} no es válido.`);
  return v;
};

// Valida los datos opcionales de una cuenta: RUT, especialidades (carreras existentes) y vigencia.
async function accountExtras(db, body) {
  const extras = {};
  if (body.rut !== undefined) {
    if (body.rut === '' || body.rut === null) extras.rut = '';
    else { const rut = normalizeRut(body.rut); if (!rut) throw httpError(400, 'El RUT no es válido.'); extras.rut = rut; }
  }
  if (body.especialidades !== undefined) {
    if (!Array.isArray(body.especialidades) || body.especialidades.length > 50) throw httpError(400, 'Las especialidades no son válidas.');
    const codes = [...new Set(body.especialidades.map(c => String(c).trim()).filter(Boolean))];
    const snaps = await Promise.all(codes.map(c => db.collection('carreras').doc(encodeURIComponent(c)).get()));
    const missing = codes.filter((_, i) => !snaps[i].exists);
    if (missing.length) throw httpError(400, `No existe la especialidad: ${missing.join(', ')}.`);
    extras.especialidades = codes;
  }
  if (body.vigenteHasta !== undefined) {
    if (body.vigenteHasta === '' || body.vigenteHasta === null) extras.vigenteHasta = '';
    else if (typeof body.vigenteHasta === 'string' && DATE.test(body.vigenteHasta)) extras.vigenteHasta = body.vigenteHasta;
    else throw httpError(400, 'La vigencia no es válida.');
  }
  return extras;
}

async function usersHandler(user, req, res) {
  const { db, auth, FieldValue } = user;

  // PATCH /api/users/:uid
  if (req.method === 'PATCH') {
    requirePermission(user, 'sistema_usuarios', 'modificar');
    const targetUid = req.query.uid;
    if (!targetUid) throw httpError(400, 'Identificador de usuario requerido.');
    if (!validId(targetUid)) throw httpError(404, 'No se encontró la cuenta.');
    const { active, role, name } = req.body || {};
    const extras = await accountExtras(db, req.body || {});
    if (active === undefined && role === undefined && name === undefined && !Object.keys(extras).length) throw httpError(400, 'No hay cambios para guardar.');
    if (active !== undefined && typeof active !== 'boolean') throw httpError(400, 'Estado de cuenta no válido.');
    if (role !== undefined && !(await activeProfileCodes(db)).has(role)) throw httpError(400, 'El perfil no es válido.');
    if (targetUid === user.uid && active === false) throw httpError(400, 'No puedes desactivar tu propia cuenta.');
    if (targetUid === user.uid && role && role !== PROTECTED_PROFILE) throw httpError(400, 'No puedes retirar tu propio perfil de administrador.');

    const ref = db.collection('users').doc(targetUid);
    const snap = await ref.get();
    if (!snap.exists) throw httpError(404, 'No se encontró la cuenta.');
    const before = snap.data();
    if (before.role === PROTECTED_PROFILE && ((role && role !== PROTECTED_PROFILE) || active === false)) {
      const adminCount = await db.collection('users').where('role', '==', PROTECTED_PROFILE).where('active', '==', true).count().get();
      if (adminCount.data().count <= 1) throw httpError(409, 'Debe existir al menos una cuenta administradora activa.');
    }
    const changes = { ...extras, updatedAt: FieldValue.serverTimestamp(), updatedBy: user.uid };
    if (active !== undefined) changes.active = active;
    if (role !== undefined) changes.role = role;
    if (name !== undefined) changes.name = text(name, 2, 150, 'El nombre');
    await ref.update(changes);
    const authChanges = {};
    if (active !== undefined) authChanges.disabled = !active;
    if (changes.name) authChanges.displayName = changes.name;
    if (Object.keys(authChanges).length) await auth.updateUser(targetUid, authChanges);
    await audit(db, FieldValue, {
      actor: user,
      action: 'user.update',
      context: { targetUid, before: { active: before.active, role: before.role }, after: { active: active ?? before.active, role: role ?? before.role }, fields: Object.keys(changes).filter(k => !['updatedAt', 'updatedBy'].includes(k)) },
    });
    return res.status(200).json({ ok: true, active: active ?? before.active, role: role ?? before.role });
  }

  // GET /api/users
  if (req.method === 'GET') {
    requirePermission(user, 'sistema_usuarios', 'consultar');
    const [snapshot, careers, profiles] = await Promise.all([
      db.collection('users').orderBy('createdAt', 'desc').limit(300).get(),
      db.collection('carreras').limit(2000).get(),
      activeProfileCodes(db),
    ]);
    await audit(db, FieldValue, { actor: user, action: 'users.list', context: { resultCount: snapshot.size } });
    const profileDocs = (await db.collection('perfiles').limit(200).get()).docs;
    const names = Object.fromEntries([...Object.entries(DEFAULT_PROFILES).map(([k, v]) => [k, v.nombre]), ...profileDocs.map(d => [d.id, d.data().nombre])]);
    return res.status(200).json({
      users: snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() })),
      careers: careers.docs.map(d => ({ code: d.data().cod_carrera, name: d.data().nombre_carrera })).sort((a, b) => a.name.localeCompare(b.name, 'es')),
      profiles: [...profiles].map(code => ({ code, name: names[code] || code })).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    });
  }

  // POST /api/users
  if (req.method === 'POST') {
    requirePermission(user, 'sistema_usuarios', 'ingresar');
    const { email, name, role } = req.body || {};
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof name !== 'string' || name.trim().length < 2) throw httpError(400, 'Completa nombre, correo y un perfil válido.');
    if (!(await activeProfileCodes(db)).has(role)) throw httpError(400, 'Completa nombre, correo y un perfil válido.');
    const extras = await accountExtras(db, req.body);
    const authUser = await auth.createUser({ email: email.trim().toLowerCase(), displayName: name.trim(), emailVerified: false, disabled: false });
    try {
      await db.collection('users').doc(authUser.uid).create({
        uid: authUser.uid, email: authUser.email, name: name.trim(), role, active: true, rut: '', especialidades: [], vigenteHasta: '', ...extras,
        createdAt: FieldValue.serverTimestamp(), createdBy: user.uid,
      });
    } catch (error) {
      await auth.deleteUser(authUser.uid);
      throw error;
    }
    await audit(db, FieldValue, { actor: user, action: 'user.create', context: { targetUid: authUser.uid, role } });
    return res.status(201).json({ user: { uid: authUser.uid, email: authUser.email, name: name.trim(), role, active: true } });
  }

  return methodNotAllowed(res, ['GET', 'POST', 'PATCH']);
}

// ---- Perfiles y matriz de permisos (misma función: el plan de Vercel limita a 12) ----
const profileView = (code, doc, userCount) => ({
  cod_perfil: code,
  nombre: doc?.nombre || DEFAULT_PROFILES[code]?.nombre || code,
  descripcion: doc?.descripcion ?? DEFAULT_PROFILES[code]?.descripcion ?? '',
  tipo: DEFAULT_PROFILES[code] ? 'Sistema' : 'Personalizado',
  vigente: code === PROTECTED_PROFILE ? true : doc?.vigente !== false,
  permisos: effectivePermissions(code, doc && doc.vigente === false ? { ...doc, vigente: true } : doc),
  usuarios: userCount,
  protegido: code === PROTECTED_PROFILE,
});

async function profilesHandler(user, req, res) {
  const { db, FieldValue } = user;
  const code = req.query.id;
  const collection = db.collection('perfiles');
  const usersWith = async c => (await db.collection('users').where('role', '==', c).limit(1).get()).size > 0;

  if (req.method === 'GET') {
    requirePermission(user, 'sistema_perfiles', 'consultar');
    const [docs, users] = await Promise.all([collection.limit(200).get(), db.collection('users').select('role').limit(5000).get()]);
    const byCode = new Map(docs.docs.map(d => [d.id, d.data()]));
    const counts = new Map();
    users.forEach(u => counts.set(u.data().role, (counts.get(u.data().role) || 0) + 1));
    const codes = [...new Set([...Object.keys(DEFAULT_PROFILES), ...byCode.keys()])];
    return res.status(200).json({
      perfiles: codes.map(c => profileView(c, byCode.get(c), counts.get(c) || 0)),
      apps: APPS, actions: ACTIONS,
    });
  }

  if (req.method === 'POST') {
    requirePermission(user, 'sistema_perfiles', 'ingresar');
    const body = req.body || {};
    const cod = typeof body.cod_perfil === 'string' ? body.cod_perfil.trim().toLowerCase() : '';
    if (!PROFILE_CODE.test(cod)) throw httpError(400, 'El código debe tener 2 a 30 caracteres: minúsculas, números y guion bajo, empezando con letra.');
    if (DEFAULT_PROFILES[cod] || (await collection.doc(cod).get()).exists) throw httpError(409, 'Ya existe un perfil con ese código.');
    const doc = { cod_perfil: cod, nombre: text(body.nombre, 2, 100, 'El nombre'), descripcion: text(body.descripcion ?? '', 0, 300, 'La descripción'), tipo: 'Personalizado', vigente: true, permisos: normalizePermissions(body.permisos), createdAt: FieldValue.serverTimestamp(), createdBy: user.uid };
    await collection.doc(cod).create(doc);
    await audit(db, FieldValue, { actor: user, action: 'profile.create', context: { cod_perfil: cod } });
    return res.status(201).json({ perfil: profileView(cod, doc, 0) });
  }

  if (req.method === 'PATCH' || req.method === 'DELETE') {
    if (typeof code !== 'string' || !(PROFILE_CODE.test(code))) throw httpError(404, 'No se encontró el perfil.');
    const ref = collection.doc(code);
    const stored = (await ref.get()).data();
    if (!stored && !DEFAULT_PROFILES[code]) throw httpError(404, 'No se encontró el perfil.');

    if (req.method === 'DELETE') {
      requirePermission(user, 'sistema_perfiles', 'eliminar');
      if (DEFAULT_PROFILES[code]) throw httpError(409, 'Los perfiles de sistema no se pueden eliminar.');
      if (await usersWith(code)) throw httpError(409, 'Hay usuarios con este perfil. Reasígnalos antes de eliminarlo.');
      await ref.delete();
      await audit(db, FieldValue, { actor: user, action: 'profile.delete', context: { cod_perfil: code } });
      return res.status(200).json({ deleted: code });
    }

    requirePermission(user, 'sistema_perfiles', 'modificar');
    if (code === PROTECTED_PROFILE) throw httpError(409, 'El perfil Administrador no se puede modificar.');
    const body = req.body || {};
    const changes = {};
    if (body.nombre !== undefined) changes.nombre = text(body.nombre, 2, 100, 'El nombre');
    if (body.descripcion !== undefined) changes.descripcion = text(body.descripcion, 0, 300, 'La descripción');
    if (body.permisos !== undefined) changes.permisos = normalizePermissions(body.permisos);
    if (body.vigente !== undefined) {
      if (typeof body.vigente !== 'boolean') throw httpError(400, 'La vigencia no es válida.');
      if (body.vigente === false && (await usersWith(code))) throw httpError(409, 'Hay usuarios con este perfil. Reasígnalos antes de darlo de baja.');
      changes.vigente = body.vigente;
    }
    if (!Object.keys(changes).length) throw httpError(400, 'No hay cambios para guardar.');
    // Un perfil de sistema que aún no está en Firestore se guarda completo la primera vez que se edita.
    const base = stored || { cod_perfil: code, nombre: DEFAULT_PROFILES[code].nombre, descripcion: DEFAULT_PROFILES[code].descripcion, tipo: 'Sistema', vigente: true, permisos: DEFAULT_PROFILES[code].permisos };
    const next = { ...base, ...changes, updatedAt: FieldValue.serverTimestamp(), updatedBy: user.uid };
    await ref.set(next);
    await audit(db, FieldValue, { actor: user, action: 'profile.update', context: { cod_perfil: code, fields: Object.keys(changes) } });
    return res.status(200).json({ perfil: profileView(code, next, 0) });
  }
  return methodNotAllowed(res, ['GET', 'POST', 'PATCH', 'DELETE']);
}

export default async function handler(req, res) {
  setNoStore(res);
  try {
    const user = await requireUser(req);
    if (req.query.resource === 'perfiles') return await profilesHandler(user, req, res);
    return await usersHandler(user, req, res);
  } catch (error) {
    return publicError(res, error);
  }
}
