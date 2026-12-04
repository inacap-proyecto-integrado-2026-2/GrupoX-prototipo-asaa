import { httpError } from './firebaseAdmin.js';

// Tablas maestras del modelo académico y de seguridad (informe de mejoras, sección 3).
// Una sola definición alimenta la validación del servidor y los formularios de Mantenedores.
//   type: code (código sin espacios) · subjectCode (sin guion, mayúsculas) · text · select · ref · items
//   id:   campos que forman el ID del documento (Firestore: colección = key).
export const ITEM_CATEGORIES = ['EPP', 'Equipo de apoyo', 'Condición ambiental', 'Medida de control'];

const code = (key, label, extra = {}) => ({ key, label, type: 'code', ...extra });
const text = (key, label, extra = {}) => ({ key, label, type: 'text', ...extra });
const ref = (key, label, to) => ({ key, label, type: 'ref', ref: to });

// El orden de las claves es el orden de los botones en Mantenedores.
export const MASTERS = {
  sedes: { label: 'Sedes', id: ['cod_sede'], fields: [code('cod_sede', 'Código de sede'), text('nombre', 'Nombre'), text('comuna', 'Comuna')] },
  areas: { label: 'Áreas', id: ['cod_area'], fields: [code('cod_area', 'Código de área'), text('nombre_area', 'Nombre del área'), ref('cod_sede', 'Sede', 'sedes')] },
  carreras: { label: 'Carreras', id: ['cod_carrera'], fields: [code('cod_carrera', 'Código de carrera'), text('nombre_carrera', 'Nombre de la carrera'), ref('cod_area', 'Área', 'areas')] },
  planes: {
    label: 'Planes de estudio',
    id: ['cod_plan'],
    fields: [code('cod_plan', 'Código de plan'), text('nombre_plan', 'Nombre del plan'), ref('cod_area', 'Área', 'areas'), ref('cod_carrera', 'Carrera', 'carreras')],
  },
  jornadas: {
    label: 'Jornadas',
    id: ['cod_jornada'],
    fields: [
      { key: 'cod_jornada', label: 'Código de jornada', type: 'select', options: [{ value: 'D', label: 'D' }, { value: 'V', label: 'V' }] },
      text('nombre_jornada', 'Nombre (Diurno / Vespertino)'),
    ],
  },
  asignaturas: {
    label: 'Asignaturas',
    id: ['cod_asignatura'],
    fields: [
      { key: 'cod_asignatura', label: 'Código de asignatura (sin guion)', type: 'subjectCode' },
      text('nombre_asignatura', 'Nombre de la asignatura'),
      ref('cod_carrera', 'Carrera', 'carreras'),
      code('cod_nivel', 'Nivel (ej. N4)'),
      text('nombre_nivel', 'Nombre del nivel', { optional: true }),
    ],
  },
  secciones: {
    label: 'Secciones',
    id: ['periodo', 'cod_asignatura', 'cod_seccion', 'cod_jornada'],
    fields: [
      code('periodo', 'Período (ej. 2026-2)'),
      ref('cod_asignatura', 'Asignatura', 'asignaturas'),
      code('cod_seccion', 'Sección (ej. C1)'),
      ref('cod_jornada', 'Jornada', 'jornadas'),
      ref('cod_carrera', 'Carrera', 'carreras'),
      code('cod_nivel', 'Nivel (ej. N4)'),
    ],
  },
  salas: { label: 'Salas', id: ['cod_sala'], fields: [code('cod_sala', 'Código de sala'), text('nombre_sala', 'Nombre de la sala'), ref('cod_sede', 'Sede', 'sedes')] },
  tipos_actividad: { label: 'Tipos de actividad', id: ['cod_act'], fields: [code('cod_act', 'Código de actividad'), text('nom_act', 'Nombre de la actividad')] },
  plantillas: {
    label: 'Plantillas de seguridad',
    id: ['cod_plantilla'],
    fields: [
      code('cod_plantilla', 'Código de plantilla'),
      text('nom_plantilla', 'Nombre de la plantilla'),
      ref('cod_act', 'Tipo de actividad', 'tipos_actividad'),
      { key: 'items', label: 'Ítems (EPP, equipos, condiciones y medidas)', type: 'items' },
    ],
  },
};

export const masterIds = Object.keys(MASTERS);
export const docId = (resource, data) => encodeURIComponent(MASTERS[resource].id.map(key => data[key]).join('_'));
// Etiqueta legible de un registro, usada por los selectores de referencias.
export const labelOf = (resource, data) => {
  const second = MASTERS[resource].fields.find(f => f.type === 'text');
  return second ? `${data[MASTERS[resource].id[0]]} · ${data[second.key]}` : String(data[MASTERS[resource].id[0]]);
};

const CODE = /^[\p{L}\p{N}._-]{1,40}$/u;
const normalizeSubject = value => String(value).replace(/[\s-]/g, '').toUpperCase();

// Valida y normaliza un cuerpo para el recurso indicado. No consulta la base de datos.
export function sanitizeMaster(resource, input) {
  const meta = MASTERS[resource];
  if (!meta) throw httpError(404, 'Mantenedor no encontrado.');
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw httpError(400, 'Los datos enviados no tienen un formato válido.');
  const output = {};
  for (const field of meta.fields) {
    const raw = input[field.key];
    if (field.type === 'items') {
      const list = raw === undefined ? [] : raw;
      if (!Array.isArray(list) || list.length > 100) throw httpError(400, 'La lista de ítems no es válida.');
      output.items = list.map((item, i) => {
        const name = typeof item?.item === 'string' ? item.item.trim() : '';
        if (!ITEM_CATEGORIES.includes(item?.categoria) || !name || name.length > 200) throw httpError(400, `El ítem ${i + 1} no es válido.`);
        return { categoria: item.categoria, item: name, marcado: Boolean(item.marcado) };
      });
      continue;
    }
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value && field.optional) continue;
    if (!value) throw httpError(400, `Completa el campo "${field.label}".`);
    if (field.type === 'text') {
      if (value.length > 200) throw httpError(400, `"${field.label}" supera los 200 caracteres.`);
      output[field.key] = value;
    } else if (field.type === 'select') {
      if (!field.options.some(o => o.value === value)) throw httpError(400, `"${field.label}" no es válido.`);
      output[field.key] = value;
    } else if (field.type === 'subjectCode') {
      const normalized = normalizeSubject(value);
      if (!/^[A-Z0-9]{2,20}$/.test(normalized)) throw httpError(400, `"${field.label}" debe tener letras y números, sin guion.`);
      output[field.key] = normalized;
    } else {
      if (!CODE.test(value)) throw httpError(400, `"${field.label}" solo admite letras, números, punto, guion y guion bajo (máx. 40).`);
      output[field.key] = field.type === 'ref' && field.ref === 'asignaturas' ? normalizeSubject(value) : value;
    }
  }
  return output;
}
