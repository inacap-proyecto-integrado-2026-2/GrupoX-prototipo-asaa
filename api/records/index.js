import { canReadAllRecords, requirePermission, requireUser } from '../../server/auth.js';
import { audit } from '../../server/audit.js';
import { httpError, methodNotAllowed, publicError, setNoStore } from '../../server/firebaseAdmin.js';
import { sanitizeRecord } from '../../server/validation.js';
import { backfillNumbers, createWithNumber, formatCleanCode } from '../../server/recordNumbers.js';
import { filterRecords, groupCompliance, history, options, row, usage } from '../../server/reports.js';

const REPORTS = ['listado', 'cumplimiento', 'uso', 'historial', 'accidentes'];

// Reportes (permiso reportes → Consultar). Se calculan sobre las últimas 500 fichas; "truncado" avisa si hay más.
async function report(user, q) {
  if (!REPORTS.includes(q.report)) throw httpError(400, 'Reporte no válido.');
  const { db } = user;
  const result = { report: q.report };
  if (q.report === 'accidentes') {
    const snap = await db.collection('accidentes').limit(500).get();
    const rawDocs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const missingRecordIds = [...new Set(rawDocs.filter(a => !a.recordNumero && /-[A-Z0-9]{15,32}$/.test(String(a.recordCode || '')) && a.recordId).map(a => a.recordId))];
    const recSnaps = missingRecordIds.length ? await Promise.all(missingRecordIds.map(id => db.collection('records').doc(id).get())) : [];
    const recNumById = new Map(recSnaps.filter(s => s.exists).map(s => [s.id, s.data().numero || s.data().numeroSeq || '']));
    const items = rawDocs.map(a => {
      const { fotos = [], firma, ...rest } = a;
      const seq = a.recordNumero || recNumById.get(a.recordId) || '';
      return { ...rest, recordNumero: seq, recordCode: formatCleanCode(a.recordCode, seq), createdAt: undefined, fotosCount: fotos.length };
    })
      .filter(a => (!q.desde || a.fechaHora.slice(0, 10) >= q.desde) && (!q.hasta || a.fechaHora.slice(0, 10) <= q.hasta)
        && (!q.sedeCode || a.sedeCode === q.sedeCode) && (!q.areaCode || a.areaCode === q.areaCode) && (!q.momento || a.momento === q.momento))
      .sort((a, b) => b.fechaHora.localeCompare(a.fechaHora));
    result.items = items;
    result.options = { sedes: [...new Map(snap.docs.map(d => d.data()).filter(a => a.sedeCode).map(a => [a.sedeCode, { value: a.sedeCode, label: a.sede || a.sedeCode }])).values()], areas: [...new Map(snap.docs.map(d => d.data()).filter(a => a.areaCode).map(a => [a.areaCode, { value: a.areaCode, label: a.area || a.areaCode }])).values()] };
    return result;
  }
  const snap = await db.collection('records').orderBy('createdAt', 'desc').limit(500).get();
  const all = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  const records = filterRecords(all, q);
  result.truncado = snap.size === 500;
  result.options = options(all);
  if (q.report === 'listado') result.items = records.map(row).sort((a, b) => b.date.localeCompare(a.date));
  if (q.report === 'cumplimiento') result.groups = groupCompliance(records, q.por);
  if (q.report === 'uso') result.uso = usage(records);
  if (q.report === 'historial') result.items = history(records, q.persona);
  return result;
}


export default async function handler(req, res) {
  setNoStore(res);
  try {
    const user = await requireUser(req);
    if (req.method === 'GET' && req.query.report) {
      requirePermission(user, 'reportes', 'consultar');
      const result = await report(user, req.query);
      await audit(user.db, user.FieldValue, { actor: user, action: 'report.view', context: { report: req.query.report } });
      return res.status(200).json(result);
    }
    if (req.method === 'POST' && req.query.action === 'backfill-numbers') {
      requirePermission(user, 'mantenedores', 'modificar');
      const result = await backfillNumbers(user.db);
      await audit(user.db, user.FieldValue, { actor: user, action: 'record.backfill', context: result });
      return res.status(200).json(result);
    }
    if (req.method === 'GET') {
      requirePermission(user, 'fichas', 'consultar');
      const base = user.db.collection('records');
      const scope = canReadAllRecords(user) ? base : base.where('ownerUid', '==', user.uid);
      const query = scope.orderBy('createdAt', 'desc').limit(100);
      const [snapshot, totalCount, practiceCount, openCount, closedCount] = await Promise.all([
        query.get(), scope.count().get(), scope.where('type', '==', 'Práctica').count().get(), scope.where('status', '==', 'open').count().get(), scope.where('status', '==', 'closed').count().get(),
      ]);
      const records = snapshot.docs
        .map(doc => { const d = doc.data(); return { id: doc.id, ...d, code: formatCleanCode(d.code, d.numeroSeq || d.numero) }; })
        .sort((a, b) => String(b.createdAt?.toMillis?.() || '').localeCompare(String(a.createdAt?.toMillis?.() || '')));
      await audit(user.db, user.FieldValue, { actor: user, action: 'records.list', context: { resultCount: records.length } });
      return res.status(200).json({ records, stats: { total: totalCount.data().count, practice: practiceCount.data().count, open: openCount.data().count, closed: closedCount.data().count } });
    }
    if (req.method === 'POST') {
      requirePermission(user, 'fichas', 'ingresar');
      const data = sanitizeRecord(req.body);
      const ref = user.db.collection('records').doc();
      const baseRecord = { ...data, ownerUid: user.uid, ownerName: user.name, createdBy: user.uid, createdAt: user.FieldValue.serverTimestamp(), updatedAt: user.FieldValue.serverTimestamp(), status: 'open' };
      const { numero, code, numeroSeq } = await createWithNumber(user.db, ref, baseRecord);
      await audit(user.db, user.FieldValue, { actor: user, action: 'record.create', recordId: ref.id, context: { code, numero, type: data.type } });
      return res.status(201).json({ record: { ...baseRecord, code, numero, numeroSeq, id: ref.id, createdAt: null, updatedAt: null } });
    }
    return methodNotAllowed(res, ['GET', 'POST']);
  } catch (error) { return publicError(res, error); }
}
