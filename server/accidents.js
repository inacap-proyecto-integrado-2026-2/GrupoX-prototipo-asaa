import { httpError } from './firebaseAdmin.js';
import { normalizeRut } from './rut.js';

export const MOMENTOS = ['Antes', 'Durante', 'Después'];
export const TIPOS_PERSONA = ['Estudiante', 'Docente'];
// Fotos y firma van dentro del documento de Firestore (límite de 1 MB): se acotan por foto y en total.
export const MAX_PHOTOS = 3;
const MAX_PHOTO_CHARS = 260_000;
const MAX_SIGNATURE_CHARS = 150_000;
const MAX_TOTAL_CHARS = 850_000;

const MAGIC = { jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46] };

function text(value, min, max, label) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (v.length < min || v.length > max) throw httpError(400, min ? `${label}: escribe entre ${min} y ${max} caracteres.` : `${label} supera los ${max} caracteres.`);
  return v;
}

// Acepta solo imágenes reales (se comprueba la firma del archivo, no solo el prefijo declarado).
function image(value, kinds, maxChars, label) {
  const match = typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || value.length > maxChars) throw httpError(400, `${label} no es válida o pesa demasiado.`);
  if (!kinds.includes(match[1])) throw httpError(400, `${label} tiene un formato no permitido.`);
  const head = Buffer.from(match[2].slice(0, 16), 'base64');
  if (!MAGIC[match[1]].every((byte, i) => head[i] === byte)) throw httpError(400, `${label} no es una imagen válida.`);
  return value;
}

// Fecha y hora del suceso en hora de Chile: "AAAA-MM-DDTHH:mm", no posterior a mañana.
function when(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(typeof value === 'string' ? value : '');
  if (!m) throw httpError(400, 'Indica la fecha y la hora del suceso.');
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  if (Number.isNaN(d.getTime()) || d.getUTCMonth() !== +m[2] - 1 || +m[4] > 23 || +m[5] > 59) throw httpError(400, 'La fecha y la hora del suceso no son válidas.');
  const tomorrow = new Date(Date.now() + 36 * 3600_000).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
  if (value.slice(0, 10) > tomorrow) throw httpError(400, 'La fecha del suceso no puede ser futura.');
  return value;
}

// Valida lo que envía el usuario. Lo que viene de la ficha (sede, sala, asignatura…) lo agrega el servidor, no el cliente.
export function sanitizeAccident(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw httpError(400, 'Los datos enviados no tienen un formato válido.');
  if (!MOMENTOS.includes(input.momento)) throw httpError(400, 'Indica si ocurrió antes, durante o después de la actividad.');
  if (!Array.isArray(input.involucrados) || input.involucrados.length < 1 || input.involucrados.length > 20) throw httpError(400, 'Indica al menos una persona afectada (máximo 20).');
  const involucrados = input.involucrados.map((p, i) => {
    const rut = normalizeRut(p?.rut);
    if (!rut) throw httpError(400, `Persona ${i + 1}: el RUT no es válido.`);
    if (!TIPOS_PERSONA.includes(p?.tipo)) throw httpError(400, `Persona ${i + 1}: indica si es estudiante o docente.`);
    return { rut, nombre: text(p?.nombre, 2, 150, `Persona ${i + 1}: nombre`), tipo: p.tipo };
  });
  const fotosIn = input.fotos === undefined ? [] : input.fotos;
  if (!Array.isArray(fotosIn) || fotosIn.length > MAX_PHOTOS) throw httpError(400, `Puedes adjuntar hasta ${MAX_PHOTOS} fotos.`);
  const fotos = fotosIn.map((f, i) => image(f, ['jpeg', 'png', 'webp'], MAX_PHOTO_CHARS, `La foto ${i + 1}`));
  const firma = image(input.firma, ['png'], MAX_SIGNATURE_CHARS, 'La firma');
  if (fotos.reduce((n, f) => n + f.length, firma.length) > MAX_TOTAL_CHARS) throw httpError(400, 'Las fotos y la firma pesan demasiado en conjunto. Adjunta menos fotos.');
  return {
    fechaHora: when(input.fechaHora),
    momento: input.momento,
    involucrados,
    descripcion: text(input.descripcion, 10, 3000, 'La descripción'),
    causaProbable: text(input.causaProbable ?? '', 0, 1500, 'La causa probable'),
    medidas: text(input.medidas, 5, 2000, 'Las medidas inmediatas y derivación'),
    reportadoPor: text(input.reportadoPor, 2, 150, 'El nombre de quien reporta'),
    fotos,
    firma,
  };
}
