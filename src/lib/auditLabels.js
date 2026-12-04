// Textos en español para las acciones que guarda la auditoría. Las desconocidas se muestran tal cual.
const MASTERS = { sedes: 'una sede', areas: 'un área', carreras: 'una carrera', jornadas: 'una jornada', planes: 'un plan', salas: 'una sala', asignaturas: 'una asignatura', secciones: 'una sección', tipos_actividad: 'un tipo de actividad', plantillas: 'una plantilla' };
const IMPORTS = { sedes: 'sedes', asignaturas: 'asignaturas', secciones: 'secciones', salas: 'salas', estudiantes: 'estudiantes', usuarios: 'usuarios' };
const FIXED = {
  'auth.session': 'Inició sesión',
  'audit.list': 'Consultó la auditoría',
  'records.list': 'Consultó el listado de fichas',
  'record.create': 'Creó una ficha',
  'record.read': 'Consultó una ficha',
  'record.update': 'Modificó una ficha',
  'record.correct': 'Corrigió una ficha',
  'record.close': 'Cerró una ficha',
  'record.export': 'Descargó el PDF de una ficha',
  'record.backfill': 'Numeró fichas antiguas',
  'correction.list': 'Consultó solicitudes de corrección',
  'correction.request': 'Solicitó una corrección',
  'correction.approved': 'Aprobó una corrección',
  'correction.rejected': 'Rechazó una corrección',
  'attendance.close': 'Cerró la asistencia (pendientes quedaron ausentes)',
  'attendance.scan': 'Registró asistencia (escáner QR o RUT)',
  'roster.read': 'Consultó una nómina de estudiantes',
  'accident.create': 'Registró un informe de accidente',
  'accident.read': 'Consultó un informe de accidente',
  'report.view': 'Consultó un reporte',
  'users.list': 'Consultó la lista de usuarios',
  'user.create': 'Creó un usuario',
  'user.update': 'Modificó un usuario',
  'profile.create': 'Creó un perfil de permisos',
  'profile.update': 'Modificó un perfil de permisos',
  'profile.delete': 'Eliminó un perfil de permisos',
};
const VERB = { create: 'Creó', update: 'Modificó', delete: 'Eliminó' };

export function actionLabel(action = '') {
  if (FIXED[action]) return FIXED[action];
  let m = /^master\.([a-z_]+)\.(create|update|delete)$/.exec(action);
  if (m) return `${VERB[m[2]]} ${MASTERS[m[1]] || `un registro de ${m[1]}`} en Mantenedores`;
  m = /^import\.([a-z_]+)$/.exec(action);
  if (m) return `Importó datos de ${IMPORTS[m[1]] || m[1]}`;
  return action;
}

export function contextText(event) {
  const c = event.context || {};
  const parts = [];
  if (c.resultCount !== undefined) parts.push(`${c.resultCount} resultados`);
  if (c.count !== undefined) parts.push(`${c.count} filas`);
  if (c.numero) parts.push(`N.º ${c.numero}`);
  if (c.reason) parts.push(c.reason);
  if (c.report) parts.push(`Reporte: ${c.report}`);
  if (c.momento) parts.push(`${c.momento} de la actividad`);
  if (c.numeradas !== undefined) parts.push(`${c.numeradas} fichas numeradas`);
  return parts.join(' · ');
}
