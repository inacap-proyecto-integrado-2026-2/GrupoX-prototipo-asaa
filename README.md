# ASAA

Aplicación React para gestionar fichas de actividades académicas seguras. La aceptación del flujo por parte del cliente se reportó verbalmente en reunión; este proyecto no inventa una firma escrita ni una fecha de aprobación.

## Estructura

```text
src/
  auth/              Firebase Authentication y perfil de sesión
  components/        navegación, campos ASAA y estados compartidos
  lib/               inicialización del SDK web
  pages/             una pantalla por ruta
  services/          cliente autenticado de la API
api/
server/              Firebase Admin, validación, permisos y auditoría
  auth/               perfil de sesión y aprovisionamiento inicial
  records/            fichas, cierres, correcciones y exportación
  users/              administración de cuentas y roles
  audit/              consulta de auditoría
```

El navegador se autentica con Firebase Authentication. Los datos pasan por funciones API de Vercel y Firebase Admin; las reglas de Firestore deniegan el acceso directo desde clientes. La cuenta inicial se aprovisiona una sola vez mediante `INITIAL_ADMIN_EMAIL`; los siguientes usuarios se crean desde Administración. Los secretos de Firebase Admin se guardan solo en variables de servidor de Vercel.

## Firebase y Vercel

El proyecto Firebase `asaa-inacap` y su app web ya están creados. Authentication tiene habilitado el acceso por correo y contraseña. La base Firestore predeterminada está en `southamerica-west1` (Santiago), con protección contra borrado; sus reglas deniegan el acceso directo del navegador. Los índices compuestos están declarados en `firestore.indexes.json`. La ubicación es una decisión permanente de Firestore.

Vercel está enlazado al repositorio `inacap-proyecto-integrado-2026-2/GrupoX-prototipo-asaa`. Las variables públicas del SDK web están en Production, Preview y Development. La API usa una cuenta de servicio dedicada con permisos de Firebase Auth y Firestore; su clave se almacena como secreto de Vercel. No se guarda una clave de servicio en el repositorio.

Para desplegar cambios de Firebase usa `firebase deploy --only auth,firestore:rules,firestore:indexes`. Para habilitar el primer acceso, crea en Firebase Authentication un usuario cuyo correo coincida con `INITIAL_ADMIN_EMAIL` en Vercel. En el primer inicio de sesión, la API aprovisiona el perfil administrador y cierra el bootstrap inicial. Las cuentas siguientes se crean desde Administración.

No subas `.env`, claves de servicio ni credenciales a GitHub. Las variables `VITE_*` son configuración pública de cliente; nunca pongas una clave privada bajo ese prefijo.

## Desarrollo y publicación

```sh
npm install
npm run dev       # Vercel CLI local para ejecutar funciones API y el frontend
npm run build     # compilación de producción
npm run preview   # vista previa del frontend compilado
```

La raíz de Vercel es este directorio, el comando de build es `npm run build` y la salida `dist`. Las funciones API se publican desde `api/`. Cada push a `main` inicia un despliegue de Production.

El override de `jwks-rsa` en `package.json` mantiene Firebase Admin compatible con el cargador CommonJS de Vercel. La versión 4 carga `jose` como ESM mediante `require()` y provoca `ERR_REQUIRE_ESM` en la función de autenticación; al actualizar dependencias, verifica también el arranque de las funciones en Vercel.

## Permisos y datos

- Perfiles y permisos (menú **Sistema**): cada usuario tiene un perfil y cada perfil una matriz por aplicación con Consultar, Ingresar, Modificar y Eliminar (`server/permissions.js` define las aplicaciones y los perfiles de sistema; los personalizados se guardan en `perfiles`). La API valida cada acción en el servidor con esa matriz y el menú solo muestra lo permitido. Sin migración: si un perfil de sistema aún no está en Firestore se usa el predeterminado, que reproduce los permisos de los antiguos roles fijos (docente, jefatura, coordinación, Prevención, Gerencia, pañol y administrador). El perfil Administrador siempre tiene acceso total. “Estudiante” no es un perfil: los estudiantes solo existen en la nómina. Las cuentas admiten RUT, varias especialidades y vigencia (`vigenteHasta`); las claves no se guardan, la persona define la suya por correo.
- Administradores: pueden actuar sobre cualquier ficha como si fueran su docente responsable (editarla, tomar asistencia, terminar la charla, cerrarla, solicitar correcciones y registrar accidentes). Los demás perfiles siguen limitados a sus propias fichas (`canActOnRecord` en `server/auth.js`).
- Docente: crea y edita fichas abiertas propias, las cierra, consulta sus registros y solicita correcciones post-cierre.
- Jefatura/coordinación/administración: consultan fichas y deciden solicitudes de corrección. La ficha vuelve al docente para editarse y se vuelve a cerrar sobre el mismo documento.
- Prevención: consulta fichas. Gerencia puede consultar auditoría y fichas según la regla amplia recogida en el informe.
- El acceso de pañol permanece deshabilitado hasta concretar la nómina institucional y los permisos pendientes. Las reglas del informe para roles distintos de docente/Prevención son amplias; la app aplica restricción mínima mientras no exista una matriz aprobada por rol.
- La importación masiva está disponible solo para administradores desde “Importar datos”. Recibe 6 CSV UTF-8 (coma o punto y coma), en este orden: sedes (`codigo,nombre,comuna`), asignaturas (`codigo_sede,cod_area,nombre_area,cod_carrera,nombre_carrera,cod_nivel,nombre_nivel,cod_asignatura,nombre_asignatura`; crea áreas, carreras y asignaturas, con el código de asignatura sin guion), secciones (`cod_jornada,cod_carrera,cod_nivel,cod_seccion,cod_asignatura,periodo`), salas (`cod_sala,nombre_sala`, sede elegida en pantalla o columna opcional `cod_sede`), estudiantes (`rut,nombre,cod_credencial_digital` y opcionales `cod_asignatura,cod_seccion,periodo` para matricular) y usuarios (`rut,nombre,correo,clave` y opcionales `perfil,especialidad`; la clave solo crea la cuenta en Firebase Authentication y no se guarda). El endpoint valida todo el archivo antes de escribir (máx. 1.000 filas; 200 en usuarios), exige RUT con dígito verificador válido y comprueba que existan las referencias. La nómina se guarda en `estudiantes` y en `enrollments` (RUT como matrícula) para la asistencia QR.
- Ficha ASAA, paso 1: sede, área, carrera, nivel y jornada filtran en cascada el buscador de asignatura (por código sin guion o nombre), que luego permite elegir sección y período. Si el usuario pertenece a una sola área (por sus `especialidades`), se propone como filtro. El catálogo (`GET api/imports` y `GET api/mantenedores?catalog=ficha`) se guarda en el navegador para el modo taller. El tipo de actividad y su plantilla (Mantenedores → Plantillas de seguridad) premarcan como sugeridos los EPP, equipos de apoyo, condiciones ambientales y medidas de control; el docente puede ajustarlos. Las plantillas dependen solo del tipo de actividad y no se filtran por área.
- Asistencia por RUT con escáner QR: desde el detalle de una ficha práctica abierta, el docente responsable abre “Tomar asistencia QR” (`/registros/:id/asistencia`), que activa la cámara del dispositivo (requiere HTTPS) y escanea el QR de la cédula de identidad o de la credencial digital INACAP (es el mismo código). De ese QR solo se usa el RUN (parámetro `RUN` de la URL del Registro Civil); el número de serie y la MRZ no se leen ni se envían. `POST api/records/:id/attendance` valida el RUT con su dígito verificador y marca *Presente*, o *Atraso* si pasan 15 minutos de la hora de inicio de la charla (hora de Chile); lo ya marcado por el docente se respeta y escanear dos veces no duplica. Si el RUT no está en la nómina de la ficha, el docente puede agregarlo (con el nombre de la tabla de estudiantes o escrito a mano). Si el QR no trae un RUN, se busca el código en `cod_credencial_digital` (opcional en la importación). También se puede escribir el RUT a mano. Toda la asistencia guarda el RUT de la persona; en la asistencia manual el docente puede indicarlo. Cada escaneo queda auditado (`attendance.scan`). Se eliminó el QR público rotativo con matrícula. Limitación: el escaneo necesita conexión; sin red se usa la asistencia manual de la ficha. La pantalla Asistencia filtra las fichas por área y rango de fechas. En el escáner, “Cerrar asistencia” deja como Ausentes a todos los que siguen Pendientes (`attendance.close`) y marca el paso como hecho. En el detalle de la ficha los pasos se muestran en orden: Tomar asistencia → Terminar charla → Cerrar ficha; solo el paso en curso está en amarillo y los hechos en verde. “Editar ficha” está en la columna lateral y el formulario ya no tiene el interruptor “La charla fue realizada”: la charla se termina desde el detalle.
- Informe de accidente: desde el detalle de la ficha, quien tenga el permiso `accidentes` → Ingresar (docente, jefatura, coordinación) abre “Registrar accidente” (`/registros/:id/accidente`): momento (antes/durante/después), fecha y hora, personas afectadas con RUT validado, descripción, causa probable, medidas inmediatas, hasta 3 fotos (se comprimen en el navegador y se guardan dentro del documento de Firestore) y firma táctil. Se guarda en la colección `accidentes` (`api/records/:id/accidents`), copiando sede, área, sala y asignatura de la ficha para poder reportar por sede/área/fecha. Los informes no se editan ni se eliminan, quedan auditados (`accident.create`, `accident.read`) y salen como sección 6 del PDF oficial de la ficha. Prevención y Gerencia solo consultan.
- Numeración de fichas: cada ficha recibe un número correlativo por año (`2026-014`, campo `numero`), asignado en transacción con un contador por año (`counters/fichas-AAAA`). La primera ficha nueva numera antes las anteriores por fecha de creación; el botón “Numerar fichas antiguas” (Reportes, requiere Mantenedores → Modificar) repite el proceso sin duplicar. El número aparece en el historial, el detalle, la auditoría y el PDF.
- Auditoría en español: las acciones se muestran con texto claro (“Registró asistencia…”), las fichas como “Ficha 2026-014 – actividad” y se filtra por usuario, fechas, acción, área y ficha (se revisan los últimos 500 eventos).
- Reportes (app `reportes`, menú **Reportes**; Jefatura, Coordinación, Prevención y Gerencia): listado de fichas filtrable por sede, área, docente, asignatura, fechas y cumplimiento; cumplimiento por docente, área o sede; uso de EPP, medidas de control, equipos y riesgos; historial de una persona por RUT o nombre; y accidentes por fecha, sede, área y momento. Todos exportan a CSV. “Cumple” significa ficha cerrada y, si es práctica, charla realizada, asistencia registrada y charla individual para los atrasos. Se calculan sobre las últimas 500 fichas (el reporte avisa si hay más) y viven en `GET api/records?report=…` para no superar el límite de 12 funciones de Vercel Hobby.
- Generación y archivo oficial de PDF: La exportación de fichas (`api/records/[recordId]/export.js`) genera documentos PDF server-side con PDFKit, incorporando código ASAA, trazabilidad, análisis de seguridad, etapas, charla y nómina de asistencia. El archivo se audita inmutablemente en Firestore y actualiza la metadata de exportación (`lastExportedAt`, `exportCount`).
- Modo taller sin conexión (Offline) y sincronización: Permite crear y editar fichas y listas de asistencia sin acceso a internet. Los datos locales se cifran en reposo con AES-GCM (256 bits) mediante la Web Crypto API. Al restablecer la conectividad, un motor de sincronización (`syncEngine.js`) procesa la cola de operaciones aplicando resolución automática de concurrencia (merge tridireccional por campo y protección contra sobrescritura de fichas cerradas).
- Las fichas no tienen operación de borrado. Las consultas, exportaciones, cierres, cambios de datos, correcciones y administración de cuentas generan eventos de auditoría.

## Alcance que falta para operación productiva

El flujo de creación, edición, cierre, consulta, administración básica de cuentas, exportación oficial PDF, modo offline cifrado, asistencia QR e importación de datos usa Firebase/Vercel. Antes de usarlo con datos reales en producción institucional faltan: despliegue y validación en el proyecto del cliente; validación en terreno de la asistencia QR con la red institucional; revisión campo a campo de la plantilla oficial con el comité de seguridad; y aprobación institucional de retención, permisos y respaldos.
