import { activeProfileCodes, requirePermission, requireUser } from '../../server/auth.js';
import { audit } from '../../server/audit.js';
import { httpError, methodNotAllowed, publicError, setNoStore } from '../../server/firebaseAdmin.js';
import { MASTERS, docId, sanitizeMaster } from '../../server/masters.js';
import { normalizeRut } from '../../server/rut.js';

// Importación masiva (informe de mejoras, sección 4): 6 archivos CSV independientes.
// Cada tipo lista sus columnas obligatorias y opcionales; el servidor valida todo antes de escribir.
const IMPORT_TYPES = {
  sedes: { required: ['codigo', 'nombre', 'comuna'], optional: [] },
  asignaturas: { required: ['codigo_sede', 'cod_area', 'nombre_area', 'cod_carrera', 'nombre_carrera', 'cod_nivel', 'nombre_nivel', 'cod_asignatura', 'nombre_asignatura'], optional: [] },
  secciones: { required: ['cod_jornada', 'cod_carrera', 'cod_nivel', 'cod_seccion', 'cod_asignatura', 'periodo'], optional: [] },
  salas: { required: ['cod_sala', 'nombre_sala'], optional: ['cod_sede'] },
  estudiantes: { required: ['rut', 'nombre'], optional: ['cod_credencial_digital', 'cod_asignatura', 'cod_seccion', 'periodo'] },
  usuarios: { required: ['rut', 'nombre', 'correo', 'clave'], optional: ['perfil', 'especialidad'] },
};
const MAX_ROWS = { usuarios: 200 };
// "Estudiante" no es un rol del sistema: los estudiantes solo existen en la nómina.
const JORNADAS = { D: 'Diurno', V: 'Vespertino' };

const clean = value => typeof value === 'string' ? value.trim() : '';
const validCode = value => /^[\p{L}\p{N}._-]{1,80}$/u.test(value);
const rowError = (index, message) => httpError(400, `Fila ${index + 2}: ${message}`);
const guard = (index, fn) => { try { return fn(); } catch (e) { throw e.statusCode ? rowError(index, e.message) : e; } };

// Catálogo para el formulario de fichas: asignaturas y secciones importadas.
async function catalog(user) {
  requirePermission(user, 'fichas', 'ingresar');
  const { db } = user;
  const [subjectsSnap, sectionsSnap, careersSnap, areasSnap, sedesSnap, enrollmentsSnap] = await Promise.all([
    db.collection('asignaturas').limit(2000).get(),
    db.collection('secciones').limit(5000).get(),
    db.collection('carreras').limit(2000).get(),
    db.collection('areas').limit(2000).get(),
    db.collection('sedes').limit(500).get(),
    db.collection('enrollments').select('codigo_asignatura', 'seccion', 'periodo').limit(20000).get(),
  ]);
  const sedeName = new Map(sedesSnap.docs.map(d => [d.data().cod_sede, d.data().nombre]));
  const areaSede = new Map(areasSnap.docs.map(d => [d.data().cod_area, d.data().cod_sede]));
  const careers = new Map(careersSnap.docs.map(d => [d.data().cod_carrera, d.data()]));
  const counts = new Map();
  enrollmentsSnap.forEach(doc => {
    const { codigo_asignatura: s, seccion, periodo } = doc.data();
    const key = `${s}\u0000${seccion}\u0000${periodo}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  const subjects = subjectsSnap.docs.map(doc => {
    const s = doc.data();
    const career = careers.get(s.cod_carrera);
    const areaCode = career?.cod_area || '';
    return { code: s.cod_asignatura, name: s.nombre_asignatura, sede: sedeName.get(areaSede.get(areaCode)) || '', sedeCode: areaSede.get(areaCode) || '', areaCode, careerCode: s.cod_carrera, career: career?.nombre_carrera || s.cod_carrera, level: s.cod_nivel };
  }).sort((a, b) => a.code.localeCompare(b.code));
  const seen = new Set();
  const sections = [];
  sectionsSnap.forEach(doc => {
    const s = doc.data();
    const base = `${s.cod_asignatura}\u0000${s.cod_seccion}\u0000${s.periodo}`;
    const key = `${base}\u0000${s.cod_jornada}`;
    if (seen.has(key)) return;
    seen.add(key);
    sections.push({ subjectCode: s.cod_asignatura, sectionCode: s.cod_seccion, period: s.periodo, jornada: s.cod_jornada, students: counts.get(base) || 0 });
  });
  sections.sort((a, b) => b.period.localeCompare(a.period) || a.subjectCode.localeCompare(b.subjectCode) || a.sectionCode.localeCompare(b.sectionCode, undefined, { numeric: true }));
  return { subjects, sections };
}

// Estudiantes de una asignatura/sección/período, para precargar la asistencia de la ficha.
async function roster(user, query) {
  requirePermission(user, 'fichas', 'ingresar');
  const [subject, section, period] = [query.subject, query.section, query.period].map(clean);
  if (![subject, section, period].every(validCode)) throw httpError(400, 'Indica asignatura, sección y período válidos.');
  const snapshot = await user.db.collection('enrollments')
    .where('codigo_asignatura', '==', subject).where('seccion', '==', section).where('periodo', '==', period)
    .limit(101).get();
  if (snapshot.size > 100) throw httpError(400, 'La nómina supera el máximo de 100 estudiantes por ficha.');
  const students = snapshot.docs
    .map(doc => ({ matricula: doc.data().matricula, rut: doc.data().rut || doc.data().matricula, name: doc.data().nombre_estudiante }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  await audit(user.db, user.FieldValue, { actor: user, action: 'roster.read', context: { subject, section, period, resultCount: students.length } });
  return { students };
}

// Falla si alguna referencia (sede, carrera, asignatura…) no existe en la base ni en lo que se importa.
async function assertRefs(db, wanted) {
  const missing = new Map();
  const unique = [...new Map(wanted.map(w => [`${w.col}/${w.id}`, w])).values()];
  for (let i = 0; i < unique.length; i += 300) {
    const chunk = unique.slice(i, i + 300);
    const snaps = await db.getAll(...chunk.map(w => db.collection(w.col).doc(encodeURIComponent(w.id))));
    snaps.forEach((snap, j) => { if (!snap.exists) missing.set(`${chunk[j].col}/${chunk[j].id}`, chunk[j]); });
  }
  if (missing.size) {
    const first = [...missing.values()].slice(0, 5).map(w => `${w.label} "${w.id}" (fila ${w.row + 2})`).join(', ');
    throw httpError(400, `No existe en el sistema: ${first}${missing.size > 5 ? ` y ${missing.size - 5} más` : ''}. Importa antes los archivos previos o créalo en Mantenedores.`);
  }
}

async function commit(user, ops) {
  const { db, FieldValue } = user;
  for (let start = 0; start < ops.length; start += 400) {
    const batch = db.batch();
    ops.slice(start, start + 400).forEach(({ col, id, data }) => batch.set(db.collection(col).doc(id), { ...data, updatedAt: FieldValue.serverTimestamp(), updatedBy: user.uid }, { merge: true }));
    await batch.commit();
  }
}

const noDuplicates = (keys, what) => { if (new Set(keys).size !== keys.length) throw httpError(400, `El archivo contiene filas duplicadas (${what}).`); };

const handlers = {
  async sedes(user, rows) {
    const docs = rows.map((r, i) => guard(i, () => sanitizeMaster('sedes', { cod_sede: r.codigo, nombre: r.nombre, comuna: r.comuna })));
    noDuplicates(docs.map(d => d.cod_sede), 'código de sede');
    await commit(user, docs.map(d => ({ col: 'sedes', id: docId('sedes', d), data: d })));
    return { count: docs.length, collections: ['sedes'] };
  },

  async asignaturas(user, rows) {
    const areas = new Map(), careers = new Map(), subjects = new Map(), wanted = [];
    rows.forEach((r, i) => guard(i, () => {
      const area = sanitizeMaster('areas', { cod_area: r.cod_area, nombre_area: r.nombre_area, cod_sede: r.codigo_sede });
      const career = sanitizeMaster('carreras', { cod_carrera: r.cod_carrera, nombre_carrera: r.nombre_carrera, cod_area: r.cod_area });
      const subject = sanitizeMaster('asignaturas', { cod_asignatura: r.cod_asignatura, nombre_asignatura: r.nombre_asignatura, cod_carrera: r.cod_carrera, cod_nivel: r.cod_nivel, nombre_nivel: r.nombre_nivel });
      if (areas.has(area.cod_area) && areas.get(area.cod_area).cod_sede !== area.cod_sede) throw httpError(400, `el área ${area.cod_area} aparece en más de una sede.`);
      if (careers.has(career.cod_carrera) && careers.get(career.cod_carrera).cod_area !== career.cod_area) throw httpError(400, `la carrera ${career.cod_carrera} aparece en más de un área.`);
      if (subjects.has(subject.cod_asignatura)) throw httpError(400, `la asignatura ${subject.cod_asignatura} está repetida.`);
      areas.set(area.cod_area, area); careers.set(career.cod_carrera, career); subjects.set(subject.cod_asignatura, subject);
      wanted.push({ col: 'sedes', id: area.cod_sede, label: 'Sede', row: i });
    }));
    await assertRefs(user.db, wanted);
    await commit(user, [
      ...[...areas.values()].map(d => ({ col: 'areas', id: docId('areas', d), data: d })),
      ...[...careers.values()].map(d => ({ col: 'carreras', id: docId('carreras', d), data: d })),
      ...[...subjects.values()].map(d => ({ col: 'asignaturas', id: docId('asignaturas', d), data: d })),
    ]);
    return { count: subjects.size, collections: ['areas', 'carreras', 'asignaturas'] };
  },

  async secciones(user, rows) {
    const docs = [], wanted = [];
    rows.forEach((r, i) => guard(i, () => {
      const d = sanitizeMaster('secciones', r);
      if (!JORNADAS[d.cod_jornada]) throw httpError(400, 'la jornada debe ser D o V.');
      docs.push(d);
      wanted.push({ col: 'carreras', id: d.cod_carrera, label: 'Carrera', row: i }, { col: 'asignaturas', id: d.cod_asignatura, label: 'Asignatura', row: i });
    }));
    noDuplicates(docs.map(d => docId('secciones', d)), 'periodo, asignatura, sección y jornada');
    await assertRefs(user.db, wanted);
    const jornadas = [...new Set(docs.map(d => d.cod_jornada))].map(cod => ({ col: 'jornadas', id: cod, data: { cod_jornada: cod, nombre_jornada: JORNADAS[cod] } }));
    await commit(user, [...jornadas, ...docs.map(d => ({ col: 'secciones', id: docId('secciones', d), data: d }))]);
    return { count: docs.length, collections: ['jornadas', 'secciones'] };
  },

  async salas(user, rows, body) {
    const defaultSede = clean(body.sede);
    const docs = [], wanted = [];
    rows.forEach((r, i) => guard(i, () => {
      const d = sanitizeMaster('salas', { cod_sala: r.cod_sala, nombre_sala: r.nombre_sala, cod_sede: r.cod_sede || defaultSede });
      docs.push(d);
      wanted.push({ col: 'sedes', id: d.cod_sede, label: 'Sede', row: i });
    }));
    noDuplicates(docs.map(d => d.cod_sala), 'código de sala');
    await assertRefs(user.db, wanted);
    await commit(user, docs.map(d => ({ col: 'salas', id: docId('salas', d), data: d })));
    return { count: docs.length, collections: ['salas'] };
  },

  async estudiantes(user, rows) {
    const students = new Map(), enrollments = [], wanted = [], credentials = new Map(), combos = new Map();
    rows.forEach((r, i) => guard(i, () => {
      const rut = normalizeRut(r.rut);
      if (!rut) throw httpError(400, `RUT no válido (${r.rut || 'vacío'}).`);
      const nombre = clean(r.nombre), credential = clean(r.cod_credencial_digital);
      if (!nombre || nombre.length > 200) throw httpError(400, 'falta el nombre o es demasiado largo.');
      if (credential.length > 200) throw httpError(400, 'la credencial digital es demasiado larga.');
      // La credencial es opcional: el QR de la cédula y de la app INACAP trae el RUN. Si se informa, se usa como respaldo del escáner.
      if (credential && credentials.has(credential) && credentials.get(credential) !== rut) throw httpError(400, 'la credencial digital está asignada a otro RUT.');
      if (credential) credentials.set(credential, rut);
      students.set(rut, { rut, nombre, ...(credential ? { cod_credencial_digital: credential } : {}) });
      const parts = [r.cod_asignatura, r.cod_seccion, r.periodo].map(clean);
      if (parts.some(Boolean)) {
        if (!parts.every(Boolean)) throw httpError(400, 'para matricular indica cod_asignatura, cod_seccion y periodo juntos.');
        const [subject, seccion, periodo] = [parts[0].replace(/[\s-]/g, '').toUpperCase(), parts[1], parts[2]];
        if (![subject, seccion, periodo].every(validCode)) throw httpError(400, 'asignatura, sección o período no válidos.');
        enrollments.push({ rut, nombre, subject, seccion, periodo, row: i });
        wanted.push({ col: 'asignaturas', id: subject, label: 'Asignatura', row: i });
        combos.set(`${subject}|${seccion}|${periodo}`, i);
      }
    }));
    await assertRefs(user.db, wanted);
    for (const [combo, row] of combos) {
      const [subject, seccion, periodo] = combo.split('|');
      const found = await user.db.collection('secciones').where('cod_asignatura', '==', subject).where('cod_seccion', '==', seccion).where('periodo', '==', periodo).limit(1).get();
      if (found.empty) throw rowError(row, `no existe la sección ${seccion} de ${subject} en ${periodo}. Importa antes las secciones.`);
    }
    const enrollmentIds = enrollments.map(e => encodeURIComponent(`${e.periodo}_${e.subject}_${e.seccion}_${e.rut}`));
    noDuplicates(enrollmentIds, 'estudiante repetido en la misma sección');
    await commit(user, [
      ...[...students.values()].map(d => ({ col: 'estudiantes', id: encodeURIComponent(d.rut), data: d })),
      // Se conserva la colección "enrollments" (con el RUT como matrícula) porque la asistencia QR actual la usa.
      ...enrollments.map((e, i) => ({ col: 'enrollments', id: enrollmentIds[i], data: { matricula: e.rut, rut: e.rut, nombre_estudiante: e.nombre, codigo_asignatura: e.subject, seccion: e.seccion, periodo: e.periodo, ...(students.get(e.rut).cod_credencial_digital ? { cod_credencial_digital: students.get(e.rut).cod_credencial_digital } : {}) } })),
    ]);
    return { count: students.size, enrolled: enrollments.length, collections: enrollments.length ? ['estudiantes', 'enrollments'] : ['estudiantes'] };
  },

  async usuarios(user, rows) {
    const { auth, db, FieldValue } = user;
    const parsed = [], wanted = [];
    const profiles = await activeProfileCodes(db);
    rows.forEach((r, i) => guard(i, () => {
      const rut = normalizeRut(r.rut);
      if (!rut) throw httpError(400, `RUT no válido (${r.rut || 'vacío'}).`);
      const nombre = clean(r.nombre), correo = clean(r.correo).toLowerCase(), clave = typeof r.clave === 'string' ? r.clave : '';
      if (nombre.length < 2 || nombre.length > 150) throw httpError(400, 'nombre no válido.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) throw httpError(400, 'correo no válido.');
      if (clave.length < 8 || clave.length > 128) throw httpError(400, 'la clave debe tener entre 8 y 128 caracteres.');
      const role = clean(r.perfil).toLowerCase() || 'docente';
      if (!profiles.has(role)) throw httpError(400, `perfil no válido (${r.perfil}). Opciones: ${[...profiles].join(', ')}. Los estudiantes no son usuarios del sistema.`);
      const especialidades = [...new Set(clean(r.especialidad).split(/[|;]/).map(clean).filter(Boolean))];
      especialidades.forEach(code => wanted.push({ col: 'carreras', id: code, label: 'Especialidad', row: i }));
      parsed.push({ row: i, rut, nombre, correo, clave, role, especialidades });
    }));
    noDuplicates(parsed.map(p => p.correo), 'correo'); noDuplicates(parsed.map(p => p.rut), 'RUT');
    await assertRefs(db, wanted);
    const created = [], skipped = [];
    for (let i = 0; i < parsed.length; i += 10) {
      await Promise.all(parsed.slice(i, i + 10).map(async p => {
        let authUser;
        try { authUser = await auth.createUser({ email: p.correo, password: p.clave, displayName: p.nombre, emailVerified: false, disabled: false }); }
        catch (e) { skipped.push({ row: p.row + 2, reason: e.code === 'auth/email-already-exists' ? 'el correo ya tiene una cuenta' : 'no se pudo crear la cuenta' }); return; }
        try {
          // La clave solo se usa para crear la cuenta en Firebase Authentication; nunca se guarda en Firestore.
          await db.collection('users').doc(authUser.uid).create({ uid: authUser.uid, email: p.correo, name: p.nombre, rut: p.rut, role: p.role, especialidades: p.especialidades, active: true, createdAt: FieldValue.serverTimestamp(), createdBy: user.uid, importedFromCsv: true });
          created.push(p.row + 2);
        } catch { await auth.deleteUser(authUser.uid).catch(() => {}); skipped.push({ row: p.row + 2, reason: 'no se pudo guardar el perfil' }); }
      }));
    }
    return { count: created.length, skipped: skipped.sort((a, b) => a.row - b.row), collections: ['users'] };
  },
};

export default async function handler(req, res) {
  setNoStore(res);
  try {
    const user = await requireUser(req);
    if (req.method === 'GET') return res.status(200).json(req.query.subject ? await roster(user, req.query) : await catalog(user));
    requirePermission(user, 'importacion', 'ingresar');
    if (req.method !== 'POST') return methodNotAllowed(res, ['GET', 'POST']);
    const { type, rows } = req.body || {};
    const spec = IMPORT_TYPES[type];
    const max = MAX_ROWS[type] || 1000;
    if (!spec || !Array.isArray(rows) || rows.length < 1 || rows.length > max) throw httpError(400, `Selecciona una importación válida (entre 1 y ${max} filas).`);
    const columns = [...spec.required, ...spec.optional];
    const normalized = rows.map((row, index) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw rowError(index, 'formato no válido.');
      const item = Object.fromEntries(columns.map(c => [c, typeof row[c] === 'string' ? (c === 'clave' ? row[c] : row[c].trim()) : '']));
      const empty = spec.required.find(c => !item[c]);
      if (empty) throw rowError(index, `falta ${empty}.`);
      if (Object.values(item).some(v => v.length > 200)) throw rowError(index, 'hay campos demasiado largos.');
      return item;
    });
    const result = await handlers[type](user, normalized, req.body);
    await audit(user.db, user.FieldValue, { actor: user, action: `import.${type}`, context: { count: result.count, collections: result.collections } });
    return res.status(200).json({ imported: result.count, ...result });
  } catch (error) { return publicError(res, error); }
}
