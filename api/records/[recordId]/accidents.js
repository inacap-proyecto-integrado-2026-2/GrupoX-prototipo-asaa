import { assertRecordAccess, requirePermission, requireUser } from '../../../server/auth.js';
import { audit } from '../../../server/audit.js';
import { httpError, methodNotAllowed, publicError, setNoStore } from '../../../server/firebaseAdmin.js';
import { sanitizeAccident } from '../../../server/accidents.js';
import { formatCleanCode } from '../../../server/recordNumbers.js';
import { validId } from '../../../server/auth.js';

// Informes de accidente de una ficha. Colección propia ("accidentes") para poder consultarlos y reportarlos por sede, área y fecha.
// GET  /api/records/:recordId/accidents          → lista (sin fotos ni firma)
// GET  /api/records/:recordId/accidents?id=ID    → un informe completo (con fotos y firma)
// POST /api/records/:recordId/accidents          → crea un informe (no se editan: quedan como registro)
export default async function handler(req, res) {
  setNoStore(res);
  try {
    if (!['GET', 'POST'].includes(req.method)) return methodNotAllowed(res, ['GET', 'POST']);
    const user = await requireUser(req);
    const { ref, record } = await assertRecordAccess(user, req.query.recordId);
    const { db, FieldValue } = user;
    const collection = db.collection('accidentes');

    if (req.method === 'GET') {
      requirePermission(user, 'accidentes', 'consultar');
      const { id } = req.query;
      if (id !== undefined) {
        if (!validId(id)) throw httpError(404, 'No se encontró el informe.');
        const snap = await collection.doc(id).get();
        if (!snap.exists || snap.data().recordId !== ref.id) throw httpError(404, 'No se encontró el informe.');
        await audit(db, FieldValue, { actor: user, action: 'accident.read', recordId: ref.id, context: { accidentId: id } });
        return res.status(200).json({ accident: { id, ...snap.data() } });
      }
      const snap = await collection.where('recordId', '==', ref.id).limit(100).get();
      const accidents = snap.docs
        .map(d => { const { fotos = [], firma, ...rest } = d.data(); return { id: d.id, ...rest, fotosCount: fotos.length, firmado: Boolean(firma) }; })
        .sort((a, b) => String(b.fechaHora).localeCompare(String(a.fechaHora)));
      return res.status(200).json({ accidents });
    }

    requirePermission(user, 'accidentes', 'ingresar');
    const data = sanitizeAccident(req.body);
    const doc = {
      ...data,
      recordId: ref.id,
      recordNumero: record.numero || '',
      recordCode: formatCleanCode(record.code, record.numeroSeq || record.numero) || record.numero || ref.id,
      recordActivity: record.activity || '',
      sede: record.sede || '', sedeCode: record.sedeCode || '',
      area: record.specialty || '', areaCode: record.areaCode || '',
      place: record.place || '',
      section: record.section || '', subjectCode: record.subjectCode || '', sectionCode: record.sectionCode || '', period: record.period || '',
      reportadoPorUid: user.uid,
      createdAt: FieldValue.serverTimestamp(),
    };
    const accidentRef = collection.doc();
    await accidentRef.create(doc);
    await audit(db, FieldValue, { actor: user, action: 'accident.create', recordId: ref.id, context: { accidentId: accidentRef.id, momento: data.momento, personas: data.involucrados.length, fotos: data.fotos.length } });
    const { fotos, firma, ...light } = doc;
    return res.status(201).json({ accident: { id: accidentRef.id, ...light, fotosCount: fotos.length, firmado: true } });
  } catch (error) { return publicError(res, error); }
}
