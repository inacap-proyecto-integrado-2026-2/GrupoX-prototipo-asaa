import { useEffect, useState } from 'react';
import { api } from '../services/api.js';

const CACHE_KEY = 'asaa.fichaCatalog.v1';
const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { return null; } };
const writeCache = data => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch { /* almacenamiento no disponible */ } };

// Catálogo para armar la ficha: asignaturas/secciones importadas y tablas maestras (sedes, áreas, carreras,
// jornadas, tipos de actividad y plantillas). Son datos no sensibles; se guardan en el navegador para el modo taller.
export function useFichaCatalog() {
  const [state, setState] = useState({ catalog: null, failed: false, cached: false });
  useEffect(() => {
    let active = true;
    Promise.all([api('/imports'), api('/mantenedores?catalog=ficha')])
      .then(([academic, masters]) => {
        const catalog = { ...academic, ...masters };
        writeCache(catalog);
        if (active) setState({ catalog, failed: false, cached: false });
      })
      .catch(() => {
        const cached = readCache();
        if (active) setState(cached ? { catalog: cached, failed: false, cached: true } : { catalog: null, failed: true, cached: false });
      });
    return () => { active = false; };
  }, []);
  return state;
}

// Categoría de la plantilla → campo de la ficha.
export const TEMPLATE_FIELDS = { EPP: 'ppe', 'Equipo de apoyo': 'equipment', 'Condición ambiental': 'environment', 'Medida de control': 'controls' };

// Opciones de un grupo de ticks: ítems de la plantilla primero, luego la lista base y lo ya seleccionado.
export function mergeOptions(base, template, field, selected = []) {
  const fromTemplate = (template?.items || []).filter(i => TEMPLATE_FIELDS[i.categoria] === field).map(i => i.item);
  return [...new Set([...fromTemplate, ...base, ...selected])];
}

// Texto sin tildes ni guiones para buscar asignaturas por código (EEL-401 = EEL401) o nombre.
export const searchKey = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s-]/g, '').toLowerCase();
