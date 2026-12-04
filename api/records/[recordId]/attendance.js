import { assertRecordAccess, can, canActOnRecord, requireUser } from '../../../server/auth.js';
import { audit } from '../../../server/audit.js';
import { httpError, methodNotAllowed, publicError, setNoStore } from '../../../server/firebaseAdmin.js';
import { lateAfterMillis } from '../../../server/attendance.js';
import { normalizeRut } from '../../../server/rut.js';

const MAX_ATTENDANCE = 100;
const rutOf = person => normalizeRut(person.rut || person.matricula);

// POST /api/records/:recordId/attendance  { rut } | { codigo }  (+ { add: true, name } para sumar a alguien fuera de la nómina)
// El docente escanea el QR de la cédula/credencial del estudiante y la asistencia queda vinculada por RUT.
export default async function handler(req, res) {
  setNoStore(res);
  try {
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
    const user = await requireUser(req);
    const { ref, record } = await assertRecordAccess(user, req.query.recordId);
    if (!can(user, 'fichas', 'modificar') || !canActOnRecord(user, record)) throw httpError(403, 'Solo el docente responsable o un administrador puede tomar la asistencia.');
    if (record.type !== 'Práctica') throw httpError(400, 'Las fichas teóricas no tienen toma de asistencia.');
    if (!['open', 'correction_open'].includes(record.status)) throw httpError(409, 'La ficha no está habilitada para registrar asistencia.');
    const { db, FieldValue } = user;
    const body = req.body || {};

    // Cerrar asistencia: quien quedó pendiente pasa a Ausente de una vez y el paso queda marcado como hecho.
    if (body.close === true) {
      const closed = await db.runTransaction(async tx => {
        const current = (await tx.get(ref)).data();
        if (!['open', 'correction_open'].includes(current.status)) throw httpError(409, 'La ficha no está habilitada para registrar asistencia.');
        const time = new Date().toISOString();
        let absent = 0;
        const attendance = (current.attendance || []).map(person => {
          if (person.state && person.state !== 'Pendiente') return person;
          absent += 1;
          return { ...person, state: 'Ausente', method: 'Cierre de asistencia', time };
        });
        tx.update(ref, { attendance, attendanceClosedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        return { attendance, absent };
      });
      await audit(db, FieldValue, { actor: user, action: 'attendance.close', recordId: ref.id, context: { absent: closed.absent } });
      return res.status(200).json({ status: 'closed', ...closed });
    }

    // Identidad: el RUT leído del QR o, si el QR trae otro código, el código de credencial digital importado.
    let rut = null;
    let knownName = '';
    if (typeof body.rut === 'string') {
      rut = normalizeRut(body.rut);
      if (!rut) throw httpError(400, 'El RUT no es válido. Revisa el dígito verificador.');
    } else if (typeof body.codigo === 'string' && body.codigo.trim() && body.codigo.length <= 200) {
      const found = await db.collection('estudiantes').where('cod_credencial_digital', '==', body.codigo.trim()).limit(1).get();
      if (found.empty) throw httpError(404, 'No se reconoce el código escaneado. Prueba con el QR de la cédula o escribe el RUT.');
      rut = found.docs[0].data().rut;
    } else throw httpError(400, 'Indica el RUT o el código escaneado.');
    const student = await db.collection('estudiantes').doc(encodeURIComponent(rut)).get();
    if (student.exists) knownName = student.data().nombre;

    const result = await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const current = snap.data();
      if (!['open', 'correction_open'].includes(current.status)) throw httpError(409, 'La ficha no está habilitada para registrar asistencia.');
      const attendance = [...(current.attendance || [])];
      const now = Date.now();
      const lateAfter = lateAfterMillis(current);
      const state = lateAfter && now > lateAfter ? 'Atraso' : 'Presente';
      const time = new Date(now).toISOString();
      const index = attendance.findIndex(person => rutOf(person) === rut);

      if (index >= 0) {
        const person = attendance[index];
        if (['Presente', 'Atraso'].includes(person.state)) return { status: 'already', name: person.name, state: person.state, attendance };
        // Pendiente o Ausente pasan a la marca del escáner; lo ya marcado por el docente se respeta.
        attendance[index] = { ...person, rut, state, method: 'QR', time };
        tx.update(ref, { attendance, updatedAt: FieldValue.serverTimestamp() });
        return { status: 'marked', name: person.name, state, attendance };
      }
      if (body.add !== true) return { status: 'not_in_roster', rut, name: knownName, attendance };
      const name = knownName || (typeof body.name === 'string' ? body.name.trim() : '');
      if (!name || name.length > 200) throw httpError(400, 'Indica el nombre de la persona.');
      if (attendance.length >= MAX_ATTENDANCE) throw httpError(409, 'La ficha alcanzó el máximo de 100 personas en la asistencia.');
      attendance.push({ name, rut, matricula: rut, state, method: 'QR', time });
      tx.update(ref, { attendance, updatedAt: FieldValue.serverTimestamp() });
      return { status: 'added', name, state, attendance };
    });
    await audit(db, FieldValue, { actor: user, action: 'attendance.scan', recordId: ref.id, context: { rut, status: result.status, state: result.state || null } });
    return res.status(200).json(result);
  } catch (error) { return publicError(res, error); }
}
