import { normalizeRut } from './rut.js';
import { formatCleanCode } from './recordNumbers.js';

const fold = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const inRange = (value, from, to) => (!from || value >= from) && (!to || value <= to);

// Cumple = ficha cerrada y, si es práctica, con charla realizada, asistencia registrada y charla individual a los atrasados.
export function compliance(r) {
  const faltas = [];
  if (r.status !== 'closed') faltas.push('Sin cerrar');
  if (r.type === 'Práctica') {
    if (!r.talkDone) faltas.push('Charla no realizada');
    const att = r.attendance || [];
    if (!att.some(a => a.state === 'Presente' || a.state === 'Atraso')) faltas.push('Sin asistencia registrada');
    if (att.some(a => a.state === 'Atraso' && !a.individualTalk)) faltas.push('Atrasos sin charla individual');
  }
  return { cumple: faltas.length === 0, faltas };
}

export function row(r) {
  const c = compliance(r);
  const cleanCode = formatCleanCode(r.code, r.numeroSeq || r.numero) || r.numero || r.id;
  return { id: r.id, numero: r.numero || '', code: cleanCode, date: r.date || '', activity: r.activity || '', type: r.type || '', sede: r.sede || '', sedeCode: r.sedeCode || '', area: r.specialty || '', areaCode: r.areaCode || '', career: r.career || '', docente: r.docente || r.ownerName || '', ownerUid: r.ownerUid || '', subjectCode: r.subjectCode || '', section: r.section || '', status: r.status, cumple: c.cumple, faltas: c.faltas };
}

export function filterRecords(records, q) {
  const text = fold(q.q);
  return records.filter(r => inRange(r.date || '', q.desde, q.hasta)
    && (!q.sedeCode || r.sedeCode === q.sedeCode)
    && (!q.areaCode || r.areaCode === q.areaCode)
    && (!q.docente || r.ownerUid === q.docente)
    && (!q.asignatura || r.subjectCode === q.asignatura)
    && (!q.cumplimiento || (q.cumplimiento === 'cumple') === compliance(r).cumple)
    && (!text || fold(`${r.numero} ${r.code} ${r.activity} ${r.docente}`).includes(text)));
}

export function options(records) {
  const uniq = (list, key, label) => [...new Map(list.filter(x => x[key]).map(x => [x[key], { value: x[key], label: label(x) }])).values()].sort((a, b) => a.label.localeCompare(b.label, 'es'));
  return {
    sedes: uniq(records, 'sedeCode', x => x.sede || x.sedeCode),
    areas: uniq(records, 'areaCode', x => x.specialty || x.areaCode),
    docentes: uniq(records, 'ownerUid', x => x.docente || x.ownerName || x.ownerUid),
    asignaturas: uniq(records, 'subjectCode', x => `${x.subjectCode} · ${x.section || ''}`.replace(/ · $/, '')),
  };
}

export function groupCompliance(records, by) {
  const key = { docente: r => r.ownerUid || r.docente, area: r => r.areaCode || r.specialty, sede: r => r.sedeCode || r.sede }[by] || (r => r.ownerUid);
  const name = { docente: r => r.docente || r.ownerName, area: r => r.specialty, sede: r => r.sede }[by] || (r => r.docente);
  const groups = new Map();
  for (const r of records) {
    const k = key(r) || 'sin-dato';
    const g = groups.get(k) || { nombre: name(r) || 'Sin dato', total: 0, cumplen: 0, cerradas: 0 };
    g.total += 1; g.cerradas += r.status === 'closed' ? 1 : 0; g.cumplen += compliance(r).cumple ? 1 : 0;
    groups.set(k, g);
  }
  return [...groups.values()].map(g => ({ ...g, porcentaje: g.total ? Math.round(g.cumplen * 100 / g.total) : 0 })).sort((a, b) => b.total - a.total);
}

export function usage(records) {
  const count = field => {
    const m = new Map();
    for (const r of records) for (const item of new Set(r[field] || [])) m.set(item, (m.get(item) || 0) + 1);
    return [...m].map(([nombre, fichas]) => ({ nombre, fichas })).sort((a, b) => b.fichas - a.fichas);
  };
  return { fichas: records.filter(r => r.type === 'Práctica').length, epp: count('ppe'), controles: count('controls'), equipos: count('equipment'), riesgos: count('risks') };
}

// Historial de una persona: por RUT (exacto, normalizado) o por nombre (sin tildes ni mayúsculas).
export function history(records, term) {
  const rut = normalizeRut(term);
  const name = fold(term);
  if (!rut && name.length < 3) return [];
  const out = [];
  for (const r of records) for (const a of r.attendance || []) {
    const hit = rut ? [a.rut, a.matricula].some(v => normalizeRut(v) === rut) : fold(a.name).includes(name);
    if (hit) out.push({ ...row(r), persona: a.name || '', rut: a.rut || a.matricula || '', estado: a.state || '', metodo: a.method || '', hora: String(a.time || '').slice(0, 16) });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
