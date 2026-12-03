// Los permisos efectivos llegan del servidor en profile.permisos (matriz por aplicación y acción, ver /api/auth/me).
// La API vuelve a validar cada acción: esto solo decide qué se muestra.
export const can = (profile, app, action = 'consultar') => Boolean(profile?.permisos?.[app]?.[action]);

// Compatibilidad: acepta el perfil completo o, como antes, solo el nombre del rol.
export const RECORD_CREATOR_ROLES = ['admin', 'docente', 'jefatura', 'coordinacion'];
export const canCreateRecords = profileOrRole => typeof profileOrRole === 'string' ? RECORD_CREATOR_ROLES.includes(profileOrRole) : can(profileOrRole, 'fichas', 'ingresar');

// Nombre visible del perfil (los perfiles personalizados traen su nombre desde el servidor).
export const ROLE_LABELS = { docente: 'Docente', panol: 'Pañol', prevencion: 'Prevención', gerencia: 'Dirección / Gerencia', jefatura: 'Jefatura', coordinacion: 'Coordinación', admin: 'Administrador' };
export const roleLabel = role => ROLE_LABELS[role] || role || '';
