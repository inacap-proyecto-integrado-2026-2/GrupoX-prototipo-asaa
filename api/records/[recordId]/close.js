import { assertRecordAccess, can, canActOnRecord, requireUser } from '../../../server/auth.js';
import { audit } from '../../../server/audit.js';
import { httpError, methodNotAllowed, publicError, setNoStore } from '../../../server/firebaseAdmin.js';

export default async function handler(req, res) {
  setNoStore(res);
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  try {
    const user = await requireUser(req);
    const { ref, record } = await assertRecordAccess(user, req.query.recordId);
    if (!can(user, 'fichas', 'modificar') || !canActOnRecord(user, record)) throw httpError(403, 'Solo el docente responsable o un administrador puede cerrar esta ficha.');
    // También cierra una corrección aprobada (p. ej. si solo se corrigió la asistencia con el escáner).
    const correcting = record.status === 'correction_open';
    if (record.status !== 'open' && !correcting) throw httpError(409, 'La ficha ya no está abierta.');
    if (record.type === 'Práctica' && (!record.talkTopic?.trim() || !record.talkDone)) throw httpError(400, 'Registra y confirma la charla de seguridad antes de cerrar.');
    await ref.update({ status: 'closed', closedAt: user.FieldValue.serverTimestamp(), closedBy: user.uid, updatedAt: user.FieldValue.serverTimestamp(), ...(correcting ? { approvedCorrectionId: user.FieldValue.delete() } : {}) });
    await audit(user.db, user.FieldValue, { actor: user, action: correcting ? 'record.correct' : 'record.close', recordId: ref.id, ...(correcting ? { context: { correctionId: record.approvedCorrectionId || null, via: 'close' } } : {}) });
    return res.status(200).json({ ok: true, status: 'closed' });
  } catch (error) { return publicError(res, error); }
}
