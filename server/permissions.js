// Aplicaciones (pantallas/módulos) del sistema y matriz de permisos por perfil.
// Se comparte con el cliente por /api/auth/me y /api/users?resource=perfiles; la API valida siempre en el servidor.
export const ACTIONS = ['consultar', 'ingresar', 'modificar', 'eliminar'];

export const APPS = [
  { key: 'resumen', nombre: 'Resumen', descripcion: 'Panel de inicio con el estado de las fichas.' },
  { key: 'fichas', nombre: 'Fichas ASAA', descripcion: 'Crear, editar, cerrar y consultar fichas propias.' },
  { key: 'fichas_todas', nombre: 'Fichas de otros usuarios', descripcion: 'Consultar las fichas de todos los docentes (solo Consultar).' },
  { key: 'correcciones', nombre: 'Decidir correcciones', descripcion: 'Aprobar o rechazar solicitudes de corrección de fichas cerradas (Modificar).' },
  { key: 'asistencia', nombre: 'Asistencia', descripcion: 'Pantalla de asistencia de las fichas.' },
  { key: 'accidentes', nombre: 'Informes de accidente', descripcion: 'Registrar y consultar informes de accidente de una ficha.' },
  { key: 'reportes', nombre: 'Reportes', descripcion: 'Historial por alumno, cumplimiento, uso de EPP y accidentes.' },
  { key: 'auditoria', nombre: 'Auditoría', descripcion: 'Trazabilidad de lo que hizo cada usuario.' },
  { key: 'mantenedores', nombre: 'Mantenedores', descripcion: 'Tablas maestras: sedes, áreas, carreras, asignaturas, plantillas…' },
  { key: 'importacion', nombre: 'Importar datos', descripcion: 'Carga masiva de los 6 archivos CSV.' },
  { key: 'sistema_perfiles', nombre: 'Sistema · Perfiles y accesos', descripcion: 'Perfiles y matriz de permisos.' },
  { key: 'sistema_usuarios', nombre: 'Sistema · Usuarios', descripcion: 'Cuentas de usuario, perfiles y vigencia.' },
];
export const appKeys = APPS.map(a => a.key);

const grant = (spec) => Object.fromEntries(Object.entries(spec).map(([app, letters]) => [app, {
  consultar: letters.includes('C'), ingresar: letters.includes('I'), modificar: letters.includes('M'), eliminar: letters.includes('E'),
}]));
const ALL = Object.fromEntries(appKeys.map(k => [k, 'CIME']));

// Perfiles de sistema: reproducen los permisos que tenían los roles fijos antes de existir la matriz.
// "Estudiante" no es un perfil: los estudiantes solo existen en la nómina de asistencia.
export const DEFAULT_PROFILES = {
  admin: { nombre: 'Administrador', descripcion: 'Acceso total. No se puede restringir.', permisos: grant(ALL) },
  docente: { nombre: 'Docente', descripcion: 'Crea, edita y cierra sus propias fichas y toma asistencia.', permisos: grant({ resumen: 'C', fichas: 'CIM', asistencia: 'C', accidentes: 'CI' }) },
  jefatura: { nombre: 'Jefatura', descripcion: 'Consulta todas las fichas y decide correcciones.', permisos: grant({ resumen: 'C', fichas: 'CIM', fichas_todas: 'C', correcciones: 'M', asistencia: 'C', accidentes: 'CI', reportes: 'C', auditoria: 'C' }) },
  coordinacion: { nombre: 'Coordinación', descripcion: 'Igual que jefatura.', permisos: grant({ resumen: 'C', fichas: 'CIM', fichas_todas: 'C', correcciones: 'M', asistencia: 'C', accidentes: 'CI', reportes: 'C', auditoria: 'C' }) },
  prevencion: { nombre: 'Prevención', descripcion: 'Consulta todas las fichas; no crea ni edita.', permisos: grant({ resumen: 'C', fichas: 'C', fichas_todas: 'C', asistencia: 'C', accidentes: 'C', reportes: 'C' }) },
  gerencia: { nombre: 'Dirección / Gerencia', descripcion: 'Consulta fichas y auditoría; no crea ni edita.', permisos: grant({ resumen: 'C', fichas: 'C', fichas_todas: 'C', asistencia: 'C', accidentes: 'C', reportes: 'C', auditoria: 'C' }) },
  panol: { nombre: 'Pañol', descripcion: 'Sin acceso hasta definir sus permisos.', permisos: grant({}) },
};
export const PROTECTED_PROFILE = 'admin';
export const SYSTEM_PROFILES = Object.keys(DEFAULT_PROFILES);
export const PROFILE_CODE = /^[a-z][a-z0-9_]{1,29}$/;

// Deja una matriz completa y solo con aplicaciones y acciones conocidas.
export function normalizePermissions(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  return Object.fromEntries(appKeys.map(app => [app, Object.fromEntries(ACTIONS.map(a => [a, source[app]?.[a] === true]))]));
}

// Permisos efectivos: el perfil guardado manda, salvo que no exista (entonces el predeterminado) o esté fuera de vigencia.
// El administrador siempre conserva todo para no quedar bloqueado.
export function effectivePermissions(code, doc) {
  if (code === PROTECTED_PROFILE) return DEFAULT_PROFILES.admin.permisos;
  if (doc) return doc.vigente === false ? normalizePermissions({}) : normalizePermissions(doc.permisos);
  return DEFAULT_PROFILES[code]?.permisos || normalizePermissions({});
}
export const hasPermission = (permisos, app, action) => Boolean(permisos?.[app]?.[action]);
