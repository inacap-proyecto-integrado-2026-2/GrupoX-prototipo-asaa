import { getServices, httpError } from './firebaseAdmin.js';
import { DEFAULT_PROFILES, effectivePermissions, hasPermission } from './permissions.js';

export async function requireUser(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) throw httpError(401, 'Inicia sesión para continuar.');
  const { auth, db, FieldValue } = getServices();
  let token;
  try { token = await auth.verifyIdToken(header.slice(7)); } catch { throw httpError(401, 'La sesión no es válida.'); }
  const ref = db.collection('users').doc(token.uid);
  let snapshot = await ref.get();
  if (!snapshot.exists && process.env.INITIAL_ADMIN_EMAIL?.toLowerCase() === token.email?.toLowerCase()) {
    const bootstrapRef = db.collection('_system').doc('bootstrap');
    await db.runTransaction(async tx => {
      const [currentUser, bootstrap] = await Promise.all([tx.get(ref), tx.get(bootstrapRef)]);
      if (!currentUser.exists && !bootstrap.exists) {
        tx.create(ref, { uid: token.uid, email: token.email, name: token.name || token.email, role: 'admin', active: true, createdAt: FieldValue.serverTimestamp(), bootstrap: true });
        tx.create(bootstrapRef, { firstAdminUid: token.uid, createdAt: FieldValue.serverTimestamp() });
      }
    });
    snapshot = await ref.get();
  }
  if (!snapshot.exists) throw httpError(403, 'La cuenta no tiene un perfil habilitado.');
  const profile = snapshot.data();
  if (!profile.active) throw httpError(403, 'La cuenta está desactivada.');
  // Vigencia de la cuenta: pasada la fecha (hora de Chile) deja de tener acceso.
  if (profile.vigenteHasta && profile.vigenteHasta < new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })) throw httpError(403, 'La vigencia de la cuenta terminó.');
  // El perfil guardado manda; si aún no existe en Firestore se usa el predeterminado (el sistema funciona sin migrar).
  const profileDoc = (await db.collection('perfiles').doc(String(profile.role)).get()).data();
  const permisos = effectivePermissions(profile.role, profileDoc);
  const perfilNombre = profileDoc?.nombre || DEFAULT_PROFILES[profile.role]?.nombre || profile.role;
  return { uid: token.uid, email: token.email || profile.email, name: profile.name || token.name || '', role: profile.role, perfilNombre, permisos, profile, db, auth, FieldValue };
}

export const can = (user, app, action) => hasPermission(user.permisos, app, action);
export function requirePermission(user, app, action) { if (!can(user, app, action)) throw httpError(403, 'No tienes permiso para realizar esta acción.'); }
export function canReadAllRecords(user) { return can(user, 'fichas_todas', 'consultar'); }
export function canManageRecords(user) { return can(user, 'correcciones', 'modificar'); }
// Actuar sobre una ficha (editar, asistencia, cerrar, pedir corrección): su docente responsable o un administrador.
export const canActOnRecord = (user, record) => record.ownerUid === user.uid || user.role === 'admin';
export function canReadRecord(user, record) { return canReadAllRecords(user) || (can(user, 'fichas', 'consultar') && record.ownerUid === user.uid); }
// Perfiles que se pueden asignar: los de sistema y los personalizados vigentes. "Estudiante" no existe como perfil.
export async function activeProfileCodes(db) {
  const docs = (await db.collection('perfiles').limit(200).get()).docs;
  const codes = new Set(Object.keys(DEFAULT_PROFILES));
  docs.forEach(d => { if (d.data().vigente === false) codes.delete(d.id); else codes.add(d.id); });
  return codes;
}
// IDs de Firestore/Firebase Auth que llegan por URL o cuerpo: solo letras, números, guion y guion bajo.
// Evita el error 500 que lanza Firestore con barras, rutas o IDs demasiado largos.
export const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
export async function assertRecordAccess(user, recordId) {
  if (!validId(recordId)) throw httpError(404, 'No se encontró la ficha.');
  const snap = await user.db.collection('records').doc(recordId).get();
  if (!snap.exists) throw httpError(404, 'No se encontró la ficha.');
  const record = snap.data();
  if (!canReadRecord(user, record)) throw httpError(403, 'No tienes acceso a esta ficha.');
  return { ref: snap.ref, record };
}
