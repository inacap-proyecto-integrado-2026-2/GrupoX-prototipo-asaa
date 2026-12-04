# ASAA — Gestión y Trazabilidad de Actividades Académicas Seguras

> **Seguridad preventiva en talleres y laboratorios, sin papel, verificable en terreno y resiliente sin conexión.**

![React](https://img.shields.io/badge/Frontend-React_%2B_Vite-0ea5e9?style=flat-square)
![Backend](https://img.shields.io/badge/API-Vercel_Serverless_(Node.js)-111827?style=flat-square)
![Database](https://img.shields.io/badge/Datos-Cloud_Firestore_(Santiago)-f59e0b?style=flat-square)
![Offline](https://img.shields.io/badge/Offline--First-AES--256--GCM-10b981?style=flat-square)
![Documentación](https://img.shields.io/badge/Evidencia-PDF_Oficial_%2B_Auditor%C3%ADa-6366f1?style=flat-square)

**ASAA** (*Análisis Seguro de Actividades Académicas*) es una plataforma web diseñada para instituciones de educación superior técnico-profesional que digitaliza, estandariza y audita de extremo a extremo la prevención de riesgos en talleres, laboratorios y actividades prácticas.

Desarrollado como **Proyecto de Título / Proyecto Integrado (INACAP, 2026)**, el sistema resuelve simultáneamente las exigencias operativas del aula práctica y los estándares de control interno, trazabilidad normativa y gobierno de datos que demandan las direcciones académicas y unidades de Prevención de Riesgos.

---

## 1. El Problema y la Propuesta de Valor

En entornos de formación práctica (mecánica, electricidad, soldadura, laboratorios químicos, construcción), la gestión preventiva tradicional basada en planillas o formularios impresos presenta brechas críticas: extravío de respaldos físicos, llenado retrospectivo sin control horario, dificultad para acreditar que los alumnos atrasados recibieron instrucción de seguridad antes de operar equipamiento, intermitencia de conectividad Wi-Fi dentro de galpones industriales y nula visibilidad en tiempo real para Prevención de Riesgos.

### ¿Por qué adoptar ASAA?

| Desafío institucional | Solución implementada en ASAA | Impacto directo |
| :--- | :--- | :--- |
| **Formularios en papel lentos o incompletos** | Catálogo académico en cascada + plantillas inteligentes que premarcan EPP, riesgos y medidas según el tipo de actividad. | Creación de fichas en pocos minutos desde computador o tablet en taller. |
| **Asistencia lenta o suplantable** | Escaneo con cámara del QR de la **Cédula de Identidad** o **Credencial Digital INACAP**, validando el RUN en tiempo real. | Toma de asistencia ágil, sin hardware propietario y con **privacidad por diseño** (no lee serie ni MRZ). |
| **Alumnos que ingresan tarde sin inducción** | Detección automática de **Atraso** pasados 15 minutos del inicio de la charla y control explícito de **charla individual**. | Ningún estudiante opera en taller sin trazabilidad de su instrucción preventiva. |
| **Talleres y galpones sin señal de internet** | Motor **Offline-First** con almacenamiento local cifrado (**AES-GCM 256 bits**) y sincronización con resolución tridireccional de conflictos. | Continuidad operacional total aunque se corte la red durante toda la jornada. |
| **Falta de validez probatoria e indicadores** | Numeración anual correlativa (`AAAA-NNN`), cierre inmutable, informes de accidente firmados, **PDF oficial** server-side y bitácora de auditoría. | Evidencia auditable al instante para comités paritarios, auditorías internas y dirección de sede. |

---

## 2. Marco de Proyecto de Título

### Objetivo General
Diseñar, construir y validar una plataforma web segura, trazable y tolerante a desconexiones para gestionar el ciclo completo de las fichas de Análisis Seguro de Actividades Académicas (ASAA), garantizando integridad documental, control de acceso basado en roles dinámicos y reportería institucional para la toma de decisiones preventivas.

### Objetivos Específicos
1. **Estandarizar la planificación y ejecución preventiva** de actividades prácticas y teóricas mediante un flujo secuencial guiado (*Asistencia → Charla de seguridad → Cierre documental*).
2. **Asegurar la trazabilidad nominal de los estudiantes** vinculando la nómina académica oficial con captura de asistencia por RUT (escáner QR de cédula/credencial o registro docente justificado), control de atrasos y entrega de charlas individuales.
3. **Garantizar integridad, confidencialidad y no repudio** mediante arquitectura *Zero-Direct-Access* sobre Firestore, control de permisos granular en servidor, inmutabilidad de fichas cerradas, flujo segregado de correcciones y auditoría completa de eventos.
4. **Habilitar continuidad operativa en recintos con baja conectividad** mediante persistencia local cifrada y sincronización transaccional libre de duplicados.
5. **Entregar visibilidad ejecutiva y respaldo formal** a través de generación automatizada de documentos PDF oficiales, registro inmutable de informes de accidente y paneles de reportería exportables.

> **Nota de transparencia metodológica:** La aceptación funcional del flujo operativo por parte de la contraparte fue reportada verbalmente en reunión de seguimiento; este repositorio mantiene trazabilidad estricta y no inventa actas firmadas ni aprobaciones formales inexistentes.

---

## 3. Alcance Funcional y Módulos del Sistema

### 3.1. Fichas ASAA y Catálogo Académico Inteligente
- **Selección jerárquica en cascada:** Sede → Área académica → Carrera → Nivel → Jornada → Buscador de Asignatura (por código sin guion o nombre) → Sección y Período, proponiendo automáticamente el área cuando el docente pertenece a una sola especialidad.
- **Plantillas preventivas sugeridas:** Al elegir el tipo de actividad, el sistema sugiere automáticamente Elementos de Protección Personal (EPP), equipos de apoyo, condiciones ambientales y medidas de control configuradas en **Mantenedores**, permitiendo ajustes del docente según el contexto real del taller.
- **Actividades prácticas y teóricas:** Las sesiones teóricas se registran y cierran de forma simplificada sin exigir matriz ASAA ni charla operativa; las prácticas activan el control completo de etapas, peligros, bloqueo/etiquetado (LOTO) y factores de riesgo.
- **Numeración correlativa anual:** Cada ficha recibe transaccionalmente un folio único por año (ej. `2026-014`) mediante contadores atómicos (`counters/fichas-AAAA`), además de su código técnico trazable.

### 3.2. Flujo Guiado en Terreno y Asistencia QR por RUT
- **Secuencia operativa clara en el detalle de ficha:** El docente visualiza los pasos en orden estricto — **1. Tomar asistencia → 2. Terminar charla → 3. Cerrar ficha** — destacando en amarillo el paso en curso y en verde las etapas completadas.
- **Escáner QR de Cédula y Credencial Digital (`/registros/:id/asistencia`):** Utiliza la cámara del dispositivo sobre HTTPS (`jsQR`) para leer el código QR de la Cédula de Identidad chilena o la Credencial Digital INACAP.
  - **Privacidad por diseño:** Del QR oficial solo se extrae el parámetro `RUN` (o `cod_credencial_digital` como respaldo), descartando número de documento/serie y datos MRZ.
  - **Regla horaria automática:** Valida el dígito verificador (Módulo 11) y marca **Presente**, o **Atraso** automáticamente si han transcurrido más de **15 minutos** desde el inicio de la charla (zona horaria `America/Santiago`).
  - **Idempotencia y flexibilidad:** Escanear dos veces no duplica registros ni sobrescribe marcas previas del docente; permite incorporar estudiantes fuera de nómina con confirmación expresa o ingresar RUT manualmente.
  - **Cierre de nómina:** El botón *Cerrar asistencia* marca como *Ausentes* a quienes permanecen pendientes y deja constancia en auditoría (`attendance.close`).

### 3.3. Informes de Accidente con Evidencia Multimedia
- **Registro estructurado (`/registros/:id/accidente`):** Momento del suceso (*antes, durante o después*), fecha y hora validada, personas afectadas con RUT verificado, descripción del evento, causa probable y medidas inmediatas adoptadas.
- **Respaldo probatorio integrado:** Captura y compresión en cliente de **hasta 3 fotografías** junto con **firma táctil** en pantalla.
- **Inmutabilidad y anexado al PDF:** Los informes no admiten edición ni borrado posterior, copian el contexto académico de la ficha para cruces estadísticos, generan eventos `accident.create` / `accident.read` y se incorporan automáticamente como **Sección 6 del PDF oficial**.

### 3.4. Cierre Inmutable, Correcciones Visadas y Archivo PDF Oficial
- **Protección post-cierre:** Las fichas no poseen operación de borrado físico. Una vez cerradas, cualquier intento de edición directa por interfaz o API recibe rechazo `409 Conflict`.
- **Flujo segregado de correcciones:** Si un docente requiere rectificar una ficha cerrada, emite una solicitud fundada; únicamente un perfil distinto con permiso de decisión (*Jefatura, Coordinación o Administración*) puede aprobarla o rechazarla, auditando el estado anterior y posterior.
- **Exportación PDF server-side (`PDFKit`):** Genera el documento oficial con folio anual, código ASAA, identificación académica, análisis de riesgos, EPP, etapas, charla, nómina detallada de asistencia e informes de accidente asociados, incrementando el contador auditado de exportaciones (`exportCount`, `lastExportedAt`).

### 3.5. Modo Taller Sin Conexión (Offline-First Cifrado)
- **Cifrado en reposo en el navegador:** Las fichas, catálogos y listas de asistencia trabajadas sin red se almacenan localmente cifradas con **AES-GCM de 256 bits** mediante la Web Crypto API (`offlineCrypto.js`, `offlineStore.js`).
- **Sincronización inteligente (`syncEngine.js`):** Al recuperar conectividad, la cola de operaciones se procesa aplicando **fusión tridireccional (*3-way merge*) campo a campo**, evitando pérdida de cambios concurrentes y respetando estrictamente el bloqueo de fichas ya cerradas en el servidor.

### 3.6. Reportería Ejecutiva y Auditoría en Lenguaje Claro
- **Centro de Reportes exportables a CSV (`/reportes`):**
  1. Listado maestro filtrable por sede, área, docente, asignatura, rango de fechas y estado de cumplimiento.
  2. Índice de **Cumplimiento Preventivo** por docente, área o sede (*ficha cerrada + charla realizada + asistencia tomada + charla individual entregada a todos los atrasos*).
  3. Estadísticas de uso de EPP, equipos de apoyo, riesgos y medidas de control.
  4. **Historial trazable por persona** (búsqueda por RUT o nombre a través de todas las fichas en que participó).
  5. Siniestralidad e informes de accidente por sede, área, fecha y momento.
- **Auditoría en español (`/auditoria`):** Traduce los eventos técnicos a glosas legibles para gestión (*"Registró asistencia por QR"*, *"Cerró la ficha"*, *"Aprobó corrección"*), identificando cada registro como `Ficha AAAA-NNN – Actividad` y permitiendo filtrar por actor, fecha, acción, área y ficha.

### 3.7. Gobierno de Accesos (RBAC Dinámico), Mantenedores e Importación Masiva
- **Matriz dinámica de permisos (`/sistema/perfiles` y `/sistema/usuarios`):** Control granular por módulo con acciones **Consultar, Ingresar, Modificar y Eliminar**, validado siempre en el servidor (`server/permissions.js`). Soporta perfiles de sistema, creación de perfiles personalizados, múltiples especialidades por usuario y **vigencia automática de cuentas** (`vigenteHasta`).
- **Mantenedores maestros (`/mantenedores`):** Administración de sedes, áreas, carreras, niveles, jornadas, asignaturas, secciones, salas, tipos de actividad y plantillas preventivas.
- **Importación masiva validada (`/importacion`):** Carga transaccional en orden de **6 archivos CSV UTF-8** (`1-sedes`, `2-asignaturas`, `3-secciones`, `4-salas`, `5-estudiantes`, `6-usuarios`) con validación previa integral de integridad referencial y dígitos verificadores de RUT antes de escribir un solo documento.

---

## 4. Arquitectura Técnica y Seguridad

```mermaid
flowchart LR
  subgraph Cliente["Navegador Web / Tablet en Taller"]
    UI["SPA React + Vite"]
    QR["Escáner Cámara (jsQR)"]
    OFF["Almacén Offline AES-256-GCM + Sync 3-Way"]
  end

  subgraph Identidad["Google Cloud / Firebase"]
    FAUTH["Firebase Authentication (JWT)"]
    FS[("Cloud Firestore · southamerica-west1 (DENY ALL)")]
  end

  subgraph Backend["Capa API Serverless (Vercel Node.js)"]
    AUTHMW["Verificación Token + Vigencia + RBAC"]
    DOMAIN["Reglas de Negocio, Validación y Auditoría"]
    PDF["Motor Documental (PDFKit)"]
  end

  UI -->|Login Email/Password| FAUTH
  UI <-->|Lectura/Escritura sin red| OFF
  QR -->|RUN extraído localmente| UI
  UI -->|HTTPS + Bearer ID Token| AUTHMW
  OFF -->|Sincronización al reconectar| AUTHMW
  AUTHMW -->|verifyIdToken| FAUTH
  AUTHMW --> DOMAIN
  DOMAIN --> PDF
  DOMAIN <-->|Firebase Admin SDK (IAM)| FS
```

### Decisiones Clave de Ingeniería
- **Arquitectura *Zero-Direct-Access* a Base de Datos:** `firestore.rules` bloquea el 100 % de las lecturas y escrituras desde clientes (`allow read, write: if false`). Toda operación atraviesa las funciones serverless autenticadas con **Firebase Admin SDK**, impidiendo manipulación de campos sensibles, autoasignación de roles o evasión de auditoría desde el navegador.
- **Residencia de datos en Chile:** Cloud Firestore opera en la región `southamerica-west1` (**Santiago de Chile**) con protección contra borrado habilitada e índices compuestos declarados en [`firestore.indexes.json`](firestore.indexes.json).
- **Optimización Serverless (12 endpoints):** Las rutas de [`api/`](api) están consolidadas estratégicamente en exactamente **12 funciones serverless** (integrando subrecursos de reportes en `GET /api/records?report=…` y perfiles en `/api/users?resource=perfiles`), permitiendo despliegue completo sin fricción incluso bajo el límite del plan Hobby de Vercel.
- **Compatibilidad criptográfica en entorno Serverless:** `package.json` fija el override `jwks-rsa@3.2.2` dentro de `firebase-admin` para evitar fallos `ERR_REQUIRE_ESM` al cargar `jose` en el runtime CommonJS de funciones Node en Vercel.
- **Bootstrap transaccional de cuenta inicial:** El primer administrador se aprovisiona una única vez mediante transacción atómica sobre `_system/bootstrap` cuando inicia sesión el correo configurado en `INITIAL_ADMIN_EMAIL`, cerrando automáticamente la puerta de autoaprovisionamiento posterior.

### Matriz de Perfiles Predeterminados

> *Nota: «Estudiante» no es un perfil de usuario del sistema; los estudiantes existen únicamente dentro de la nómina académica para efectos de asistencia y trazabilidad.*

| Perfil | Código | Alcance predeterminado en el sistema |
| :--- | :--- | :--- |
| **Administrador** | `admin` | Acceso irrestricto a los 12 módulos (protegido contra autobloqueo) y facultad para actuar operativamente sobre cualquier ficha (editar, tomar asistencia, terminar charla, cerrar, solicitar correcciones y registrar accidentes; `canActOnRecord` en `server/auth.js`). |
| **Docente** | `docente` | Crea, edita y cierra sus fichas abiertas; toma asistencia QR/manual; solicita correcciones; registra accidentes. |
| **Jefatura** | `jefatura` | Consulta fichas globales, decide solicitudes de corrección, gestiona fichas propias, registra accidentes, consulta reportes y auditoría. |
| **Coordinación** | `coordinacion` | Permisos equivalentes a Jefatura para supervisión académico-operativa. |
| **Prevención** | `prevencion` | Consulta transversal de todas las fichas, asistencias, informes de accidente y reportes preventivos (solo lectura). |
| **Dirección / Gerencia** | `gerencia` | Consulta ejecutiva global de fichas, reportes de cumplimiento, accidentes y bitácora de auditoría. |
| **Pañol** | `panol` | Perfil reservado sin permisos activos hasta la definición institucional de entrega de equipamiento. |

### Estructura del Repositorio

```text
prototipo-asaa/
├── api/                        # 12 funciones Serverless de Vercel (capa HTTP REST)
│   ├── audit/index.js          # Consulta filtrada de eventos de auditoría
│   ├── auth/me.js              # Sesión activa, bootstrap inicial y matriz efectiva de permisos
│   ├── imports/index.js        # Carga masiva validada de los 6 CSV y catálogo académico
│   ├── mantenedores/index.js   # CRUD de tablas maestras y plantillas preventivas
│   ├── records/                # Ciclo de vida de fichas ASAA y reportes (?report=...)
│   │   ├── index.js
│   │   ├── [recordId].js
│   │   └── [recordId]/         # attendance, close, corrections, accidents, export (PDF)
│   └── users/index.js          # Administración de cuentas, vigencias y perfiles (?resource=perfiles)
├── server/                     # Lógica de dominio, seguridad y servicios compartidos de backend
│   ├── auth.js                 # Autenticación Bearer, control de vigencia y guardas de acceso
│   ├── permissions.js          # Definición de las 12 apps y resolución de matriz RBAC
│   ├── validation.js           # Sanitización estricta de entradas y esquemas de ficha
│   ├── pdfGenerator.js         # Generación server-side del documento oficial ASAA con PDFKit
│   ├── recordNumbers.js        # Foliación correlativa anual transaccional (AAAA-NNN)
│   ├── accidents.js            # Validación y persistencia inmutable de informes de accidente
│   ├── attendance.js           # Reglas de asistencia, tolerancia de 15 min y cierre de nómina
│   ├── reports.js              # Agregaciones analíticas de cumplimiento, EPP y siniestralidad
│   ├── masters.js              # Gestión de catálogos académicos y plantillas de seguridad
│   ├── rut.js                  # Normalización y validación Módulo 11 de RUT chileno
│   ├── audit.js                # Escritura estandarizada de eventos de auditoría
│   └── firebaseAdmin.js        # Inicialización segura de Firebase Admin SDK
├── src/                        # Aplicación cliente (React + React Router + Vite)
│   ├── auth/                   # Proveedor de sesión Firebase y estado del perfil
│   ├── components/             # Layout adaptativo, campos ASAA, selectores en cascada y guardas
│   ├── lib/                    # Motor offline cifrado (AES-GCM), syncEngine, permisos y etiquetas
│   ├── pages/                  # Pantallas por módulo (Dashboard, Fichas, QR, Accidentes, Reportes…)
│   └── services/api.js         # Cliente HTTP autenticado con soporte de contingencia offline
├── docs/                       # Evidencia de ingeniería y recursos de demostración
│   ├── plan-pruebas.md         # Matriz ejecutada de pruebas funcionales y de seguridad (CP-01..CP-S4)
│   ├── cuentas-prueba.md       # Perfiles de prueba para evaluación funcional
│   └── datos-ejemplo/          # Set de 6 CSV sintéticos con RUT válidos para demostración inmediata
├── firestore.rules             # Bloqueo total de acceso directo desde clientes
└── firestore.indexes.json      # Definición de índices compuestos de Cloud Firestore
```

---

## 5. Calidad de Software y Validación Experimental

El sistema cuenta con un plan formal de verificación documentado en [`docs/plan-pruebas.md`](docs/plan-pruebas.md), ejecutado sobre entorno desplegado en la nube (Vercel + Firebase):

- **Pruebas Funcionales y de Integración (`CP-01` a `CP-15`):** **14/15 casos aprobados** (creación de fichas prácticas y teóricas, registro de charla, asistencia manual auditada, detección automática de atrasos y charla individual, bloqueo post-cierre `409`, exportación PDF íntegra, rechazo de autoaprobación de correcciones y visación por jefatura), quedando únicamente la prueba de desconexión física en terreno (`CP-10`) y lectura óptica con cédulas físicas masivas para validación presencial.
- **Pruebas de Endurecimiento y Seguridad (`CP-S1` a `CP-S4`):**
  - `CP-S1` **Autenticación (15/15):** Rechazo total (`401`/`403`) ante peticiones sin token, tokens adulterados, cuentas desactivadas y lecturas directas al SDK de Firestore.
  - `CP-S2` **Control de Roles (29/29):** Verificación exhaustiva contra escalamiento de privilegios, lectura de fichas ajenas o escritura por roles de solo consulta.
  - `CP-S3` **Inmutabilidad Documental (9/9):** Imposibilidad de alterar campos, nómina o estado de fichas cerradas incluso con credenciales de administrador fuera del flujo auditado de correcciones.
  - `CP-S4` **Resiliencia ante Datos Malformados / Fuzzing:** Cargas de 20.000 caracteres, inyección de etiquetas HTML, JSON truncado, IDs con rutas (`../`) e importaciones corruptas respondidas limpiamente con códigos `4xx` controlados y **cero errores `500`**.

---

## 6. Instalación, Configuración y Despliegue

### Requisitos Previos
- **Node.js** 20 LTS o superior y `npm`.
- Proyecto en **Firebase** con *Authentication* (Email/Password) y *Cloud Firestore* habilitados.
- **Vercel CLI** (`npx vercel`) para emular localmente tanto el frontend como las funciones serverless de `api/`.

### Variables de Entorno

Crea un archivo `.env.local` en la raíz (nunca lo subas al control de versiones; `.env*` no debe contener claves privadas bajo el prefijo `VITE_`):

```bash
# Configuración pública del SDK Web de Firebase (Cliente Vite)
VITE_FIREBASE_API_KEY=tu_api_key_publica
VITE_FIREBASE_AUTH_DOMAIN=tu-proyecto.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=tu-proyecto
VITE_FIREBASE_APP_ID=tu_app_id
VITE_FIREBASE_MESSAGING_SENDER_ID=tu_sender_id

# Secretos exclusivos de servidor (Vercel Serverless / Firebase Admin)
FIREBASE_PROJECT_ID=tu-proyecto
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxxx@tu-proyecto.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"

# Correo que recibirá el perfil Administrador en el primer inicio de sesión (bootstrap único)
INITIAL_ADMIN_EMAIL=admin@institucion.cl
```

### Ejecución en Entorno Local

```bash
# 1. Instalar dependencias
npm install

# 2. Levantar entorno completo (Frontend Vite + Funciones Serverless API)
npm run dev

# Alternativa solo interfaz web (sin API local)
npm run dev:web

# 3. Compilar versión optimizada de producción
npm run build
npm run preview
```

### Despliegue en Producción y Puesta en Marcha Rápida
1. **Reglas e índices de Firestore:** Ejecuta `firebase deploy --only auth,firestore:rules,firestore:indexes`.
2. **Primer acceso (Bootstrap):** Crea en *Firebase Authentication* un usuario con el correo definido en `INITIAL_ADMIN_EMAIL`. Al iniciar sesión por primera vez en la aplicación, la API creará su perfil `admin` y sellará el bootstrap inicial.
3. **Carga rápida para demostración:** Revisa las instrucciones en [`docs/datos-ejemplo/LEEME.md`](docs/datos-ejemplo/LEEME.md) para crear un tipo de actividad en **Mantenedores** e importar en 1 minuto los **6 archivos CSV sintéticos** (1 sede, 2 áreas, 3 asignaturas, 3 secciones, 3 salas, 12 estudiantes con RUT válido y 1 docente de prueba).

---

## 7. Hoja de Ruta hacia Operación Productiva Institucional

El sistema se encuentra completamente funcional en su ciclo operativo y documental sobre infraestructura cloud real (`asaa-inacap` en Firebase Santiago + despliegue continuo desde `main` en Vercel). Para su paso definitivo a operación con datos reales institucionales se contemplan cuatro hitos de implantación:

1. **Aprovisionamiento en tenencia definitiva del cliente:** Despliegue sobre las cuentas corporativas definitivas de la institución y configuración de políticas de respaldo automatizado (PITR).
2. **Validación de campo en talleres:** Pruebas presenciales de escaneo QR con cédulas físicas bajo condiciones lumínicas y de conectividad reales de la red institucional.
3. **Homologación normativa final del formato PDF:** Revisión campo a campo de la plantilla documental junto al Comité Paritario / Dirección de Prevención de Riesgos.
4. **Gobierno de retención y rol Pañol:** Definición institucional de plazos de retención histórica y activación de permisos específicos para la unidad de Pañol.

---

## 8. Créditos Académicos

**Proyecto Integrado / Proyecto de Título — Ingeniería en Informática**  
**Institución:** INACAP — Sede Santiago, Chile (2026)  
**Equipo Desarrollador:**
- **Marcelo Díaz Flores**
- **Aníbal San Martín**

---
*Documentación técnica y funcional alineada con la versión vigente de la rama `main`.*
