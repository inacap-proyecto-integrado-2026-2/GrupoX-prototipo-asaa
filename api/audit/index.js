import { requirePermission, requireUser } from '../../server/auth.js';
import { audit } from '../../server/audit.js';
import { methodNotAllowed, publicError, setNoStore } from '../../server/firebaseAdmin.js';

const fold = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const day = event => event.createdAt?.toDate ? event.createdAt.toDate().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }) : '';

// Auditoría con filtros (usuario, fechas, acción, ficha o área). Cada evento trae el nombre de su ficha ("2026-014 – Soldadura")
// en vez del identificador interno. Se revisan los últimos 500 eventos. Con ?options=1 solo devuelve las opciones de los filtros (sin eventos y sin registrar consulta).
export default async function handler(req, res) {
  setNoStore(res);
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    const user = await requireUser(req); requirePermission(user, 'auditoria', 'consultar');
    const { usuario, desde, hasta, accion, ficha, areaCode } = req.query;
    const optionsOnly = req.query.options === '1';
    const snapshot = await user.db.collection('auditEvents').orderBy('createdAt', 'desc').limit(500).get();
    let events = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    const ids = [...new Set(events.map(e => e.recordId).filter(Boolean))];
    const records = new Map();
    if (ids.length) for (const d of await user.db.getAll(...ids.map(id => user.db.collection('records').doc(id)))) if (d.exists) records.set(d.id, d.data());
    events = events.map(e => {
      const r = records.get(e.recordId);
      return { ...e, recordLabel: r ? `Ficha ${r.numero || r.code} – ${r.activity}` : (e.recordId ? 'Ficha eliminada o no disponible' : ''), recordArea: r?.specialty || '', recordAreaCode: r?.areaCode || '' };
    }).filter(e => (!usuario || fold(`${e.actorEmail} ${e.actorRole}`).includes(fold(usuario)))
      && (!accion || e.action === accion)
      && (!desde || day(e) >= desde) && (!hasta || day(e) <= hasta)
      && (!areaCode || e.recordAreaCode === areaCode)
      && (!ficha || fold(e.recordLabel).includes(fold(ficha))));
    const actions = [...new Set(snapshot.docs.map(d => d.data().action))].sort();
    const areas = [...new Map([...records.values()].filter(r => r.areaCode).map(r => [r.areaCode, { value: r.areaCode, label: r.specialty || r.areaCode }])).values()];
    if (optionsOnly) {
      const users = (await user.db.collection('users').get()).docs.map(d => d.data()).filter(u => u.email)
        .map(u => ({ email: u.email, name: u.name || '' })).sort((x, y) => x.email.localeCompare(y.email, 'es'));
      return res.status(200).json({ events: [], actions, areas, users });
    }
    await audit(user.db, user.FieldValue, { actor: user, action: 'audit.list', context: { resultCount: events.length } });
    return res.status(200).json({ events: events.slice(0, 200), actions, areas });
  } catch (error) { return publicError(res, error); }
}
