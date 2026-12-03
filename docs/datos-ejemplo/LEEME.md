# Datos de ejemplo (inventados)

Seis CSV para probar la app sin datos reales: 1 sede, 2 áreas, 3 asignaturas, 3 secciones, 3 salas, 12 estudiantes y 1 docente.
Los RUT son inventados pero con dígito verificador válido.

1. En **Mantenedores → Tipos de actividad** crea al menos uno (p. ej. `SOLD` · Soldadura) y, si quieres ticks sugeridos, una **plantilla** con EPP y medidas.
2. En **Importar datos** carga los archivos en orden: 1-sedes, 2-asignaturas, 3-secciones, 4-salas, 5-estudiantes y, opcional, 6-usuarios.
3. Crea una ficha: sede Demo → área Mecánica → carrera → nivel → jornada → asignatura MEC1010 → sección C1. La nómina trae 5 estudiantes.
4. Para la asistencia por RUT usa los de `5-estudiantes.csv` (se pueden escribir a mano).

Aviso: la importación escribe en el Firebase del proyecto, y `6-usuarios.csv` crea una cuenta real en Firebase Authentication
(correo ficticio, la clave del archivo). Omite ese archivo si no la necesitas; como administrador ya puedes crear fichas.
