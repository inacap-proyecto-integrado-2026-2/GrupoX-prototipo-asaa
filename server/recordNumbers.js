// Numeración correlativa de fichas por año ("2026-014"). El contador vive en counters/fichas-AAAA y se incrementa en transacción.
const pad = n => String(n).padStart(3, '0');
const yearOf = date => (/^(\d{4})-/.exec(String(date || ''))?.[1]) || String(new Date().getFullYear());

// Crea la ficha con su número en una sola transacción (si falla la creación, no se consume el número).
export async function createWithNumber(db, ref, record) {
  const year = yearOf(record.date);
  const counter = db.collection('counters').doc(`fichas-${year}`);
  // Primera ficha numerada del año: antes se numeran las anteriores para que conserven su orden cronológico.
  if (!(await counter.get()).exists) await backfillNumbers(db);
  return db.runTransaction(async tx => {
    const n = ((await tx.get(counter)).data()?.n || 0) + 1;
    const numero = `${year}-${pad(n)}`;
    tx.set(counter, { n });
    tx.create(ref, { ...record, numero, numeroAnio: Number(year), numeroSeq: n });
    return numero;
  });
}

// Numera las fichas anteriores a este cambio, de la más antigua a la más nueva. Idempotente: solo toca las que no tienen número.
export async function backfillNumbers(db) {
  const snap = await db.collection('records').orderBy('createdAt', 'asc').limit(2000).get();
  let done = 0;
  for (const doc of snap.docs) {
    if (doc.data().numero) continue;
    const year = yearOf(doc.data().date);
    const counter = db.collection('counters').doc(`fichas-${year}`);
    await db.runTransaction(async tx => {
      const [c, r] = await Promise.all([tx.get(counter), tx.get(doc.ref)]);
      if (r.data()?.numero) return;
      const n = (c.data()?.n || 0) + 1;
      tx.set(counter, { n });
      tx.update(doc.ref, { numero: `${year}-${pad(n)}`, numeroAnio: Number(year), numeroSeq: n });
      done += 1;
    });
  }
  return { numeradas: done, revisadas: snap.size };
}
