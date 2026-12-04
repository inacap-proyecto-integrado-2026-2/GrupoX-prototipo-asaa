// Numeración correlativa de fichas por año ("2026-014") y código institucional sin hash aleatorio final.
const pad = n => String(n).padStart(3, '0');
const yearOf = date => (/^(\d{4})-/.exec(String(date || ''))?.[1]) || String(new Date().getFullYear());
const compact = value => String(value || 'NA').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 8) || 'NA';

export function buildCorrelativeCode(data, seq) {
  const prefix = `ASAA-${compact(data.sede)}-${compact(data.place)}-${compact(data.docente)}-${String(data.date || '').replaceAll('-', '')}`;
  return seq ? `${prefix}-${pad(seq)}` : prefix;
}

// Limpia códigos antiguos que terminaban con el ID aleatorio de Firestore (20 caracteres alfanuméricos) y pone su correlativo.
export function formatCleanCode(code, numeroOrSeq) {
  const raw = String(code || '').trim();
  const seqMatch = /(\d+)$/.exec(String(numeroOrSeq || ''));
  const seqStr = seqMatch ? pad(Number(seqMatch[1])) : '';
  if (!raw) return seqStr ? `ASAA-${seqStr}` : '';
  const stripped = raw.replace(/-[A-Z0-9]{15,32}$/, '');
  if (stripped !== raw) return seqStr ? `${stripped}-${seqStr}` : stripped;
  return raw;
}

// Crea la ficha con su número y su código correlativo en una sola transacción (si falla la creación, no se consume el número).
export async function createWithNumber(db, ref, record) {
  const year = yearOf(record.date);
  const counter = db.collection('counters').doc(`fichas-${year}`);
  // Primera ficha numerada del año: antes se numeran las anteriores para que conserven su orden cronológico.
  if (!(await counter.get()).exists) await backfillNumbers(db);
  return db.runTransaction(async tx => {
    const n = ((await tx.get(counter)).data()?.n || 0) + 1;
    const numero = `${year}-${pad(n)}`;
    const code = buildCorrelativeCode(record, n);
    tx.set(counter, { n });
    tx.create(ref, { ...record, code, numero, numeroAnio: Number(year), numeroSeq: n });
    return { numero, code, numeroSeq: n };
  });
}

// Numera y limpia códigos de fichas anteriores, de la más antigua a la más nueva. Idempotente.
export async function backfillNumbers(db) {
  const snap = await db.collection('records').orderBy('createdAt', 'asc').limit(2000).get();
  let done = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    const hasHash = /-[A-Z0-9]{15,32}$/.test(String(data.code || ''));
    if (data.numero && !hasHash) continue;
    const year = yearOf(data.date);
    const counter = db.collection('counters').doc(`fichas-${year}`);
    await db.runTransaction(async tx => {
      const [c, r] = await Promise.all([tx.get(counter), tx.get(doc.ref)]);
      const cur = r.data() || {};
      if (cur.numero) {
        const clean = formatCleanCode(cur.code, cur.numeroSeq || cur.numero);
        if (clean && clean !== cur.code) {
          tx.update(doc.ref, { code: clean });
          done += 1;
        }
        return;
      }
      const n = (c.data()?.n || 0) + 1;
      const numero = `${year}-${pad(n)}`;
      const code = formatCleanCode(cur.code, n) || buildCorrelativeCode(cur, n);
      tx.set(counter, { n });
      tx.update(doc.ref, { code, numero, numeroAnio: Number(year), numeroSeq: n });
      done += 1;
    });
  }
  return { numeradas: done, revisadas: snap.size };
}
