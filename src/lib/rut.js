// Extrae el RUN de lo que trae el QR del carnet de identidad chileno (y de la credencial digital INACAP, que es el mismo QR).
// Ese QR es una URL del Registro Civil con parámetros como RUN, type, serial y mrz: solo se usa el RUN;
// el número de serie y la zona MRZ nunca se leen ni se envían al servidor.
export function extractRun(text) {
  const value = String(text || '').trim();
  try {
    const url = new URL(value);
    const run = [...url.searchParams].find(([key]) => key.toLowerCase() === 'run')?.[1];
    if (run) return run.trim();
  } catch { /* no es una URL */ }
  const match = /(\d{1,2}\.?\d{3}\.?\d{3}-[\dkK])/.exec(value);
  return match ? match[1] : null;
}
