# Flujo de datos y especificación para la base de datos

**Sistema:** SIGEP (Sistema de Gestión de Sesiones del Pleno) · **Base:** SQL Server · **Fecha:** 1 de diciembre de 2026

Punto de partida para diseñar el esquema. Dice qué datos existen, de dónde vienen, cómo cambian, qué se guarda y qué se calcula. Las reglas completas de cada operación están en [CONTRATO_API.md](CONTRATO_API.md): si algo difiere en el **comportamiento**, manda el contrato. Las tablas y columnas pendientes son una propuesta y se pueden mejorar.

## 1. Antes de empezar

1. **Ya existen 7 tablas** (marcadas "Hecha" en la sección 5). No se rediseñan desde cero.
2. El esquema se versiona con **migraciones de EF Core** en el repositorio `SIGEP-bk` (`src/Sigep.Data`). Todo cambio a la base entra como migración; un script ejecutado aparte desincronizaría el modelo.
3. Las reglas de negocio viven en C# (`Sigep.Core`), no en triggers ni procedimientos almacenados. La base protege la **integridad**: llaves, unicidad y `CHECK`.
4. Las tablas y columnas se nombran en español y PascalCase (`ListaCerrada`).
5. Las columnas `json` existentes usan el tipo nativo, que requiere **SQL Server 2025** (ver sección 9).

## 2. Panorama

```mermaid
flowchart LR
  U[Persona usuaria] --> F[Cliente web React]
  F -->|usuario y contraseña| S[SISEG]
  F -->|solo administración de TI| E[Microsoft Entra ID]
  F -->|token y JSON| A[API .NET 10]
  A -->|valida el token| S
  A -->|valida la firma| E
  A --> B[(SQL Server)]
  A --> D[Carpeta de archivos]
  A -. pendiente .-> C[Correo]
```

- El cliente nunca accede a la base. Su caché y sus borradores de formulario viven en el navegador y no forman parte de este esquema.
- SISEG y Entra solo dicen **quién** es la persona. El **rol** se busca en `Usuarios` en cada petición. No se guardan contraseñas ni tokens.
- El rol `administrador-ti` vive en la configuración del servidor, no en la base.
- La base guarda los **metadatos** de los archivos; el contenido va a una carpeta del servidor.

## 3. Modelo conceptual

```mermaid
erDiagram
  Calendarios ||..o{ Sesiones : "genera las ordinarias"
  Sesiones |o--o{ Puntos : contiene
  Sesiones ||--o{ Ausencias : registra
  Integrantes ||--o{ Ausencias : falta
  Puntos ||--o| Votaciones : tiene
  Votaciones ||--o{ VotacionQuorum : incluye
  Integrantes ||--o{ VotacionQuorum : figura
  Puntos ||--o{ Archivos : adjunta
  Puntos ||--o| AvisosEdicion : pendiente
  Puntos ||--o{ HistorialPuntos : historial
  Sesiones ||..o{ CorreosEnviados : "sin llave foránea"
  Generaciones ||--o{ ArchivoSesiones : archiva
  Generaciones ||--o{ ArchivoPuntos : archiva
  Usuarios ||--o{ BitacoraAccesos : cambios
  Subidas ||--o{ SubidaPartes : partes
```

`SecretarioEjecutivo`, `Catalogos` y los datos de configuración del correo no dependen de una sesión.

## 4. Flujos

### 4.1 Vida de una sesión

```mermaid
flowchart TD
  G[Generar calendario anual] --> O[Sesión ordinaria]
  X[Crear extraordinaria] --> P
  O --> P[Registro de puntos]
  P -->|cerrar lista| L[Lista cerrada]
  L -->|reabrir| P
  L -->|comenzar: fija HoraInicio| C[En curso]
  C -->|celebrar: fija HoraFin y congela datos| Z[Celebrada]
  P -->|pasó la fecha| V[No celebrada, solo lectura]
  L -->|pasó la fecha| V
  C -->|pasó la fecha| V
```

| Paso | Qué se escribe, en una sola transacción |
|---|---|
| Generar calendario | `Calendarios` y una fila en `Sesiones` por fecha |
| Agregar o quitar asueto o vacaciones | `Calendarios`; se eliminan o crean sesiones ordinarias sin puntos |
| Crear extraordinaria | Una fila en `Sesiones` |
| Eliminar extraordinaria no celebrada | Se borra con sus puntos, archivos, avisos e historial |
| Cerrar o reabrir lista | `Sesiones.ListaCerrada`. Cerrar exige que la sesión no tenga avisos de edición pendientes |
| Registrar asistencia | `Ausencias`: solo se guardan las ausencias; sin fila, la persona está presente |
| Comenzar | `Sesiones.HoraInicio`. Exige lista cerrada y que sea la sesión próxima |
| Celebrar | `Celebrada`, `CelebradaEn`, `HoraFin`; copia congelada de asistentes y secretario ejecutivo; los puntos **sin tratar** pasan a la papelera |
| Editar acta | `Sesiones.ActaBloques`, solo con la sesión celebrada |

Los estados "próxima", "pendiente" y "no celebrada" **no se guardan**: se calculan con la fecha del servidor.

Con la sesión celebrada solo cambian sus horarios, los bloques editados del acta y la marca de engrose enviado.

### 4.2 Vida de un punto

```mermaid
flowchart TD
  N[Crear punto] --> S[En una sesión]
  B[Guardar borrador] --> PB[Papelera: borrador]
  PB -->|restaurar, validación completa| S
  S -->|trasladar| S
  S -->|mover a borradores| PB
  S -->|retirar sin tratar| PP[Papelera: pendiente]
  S -->|celebrar sin tratar| PP
  S -->|eliminar| PE[Papelera: eliminado]
  PP -->|restaurar| S
  PE -->|restaurar| S
  PB -->|eliminar definitivo| Y[Se borra con sus archivos]
```

- La **papelera es global**: no pertenece a ninguna sesión y ninguna operación de sesión o de calendario la toca. Recuerda la sesión de origen aunque esa sesión ya no exista.
- Un borrador puede estar incompleto: el remitente y los textos pueden faltar. La sección es obligatoria.
- Al **editar** un punto se guardan juntos el punto, su aviso de edición (uno por punto; se reemplaza) y un evento en el historial.
- El historial registra `creado`, `editado`, `trasladado` y `eliminado`.
- Retirar, eliminar, trasladar o mover a borradores borra el aviso pendiente.
- Restaurar y trasladar ponen el punto al final de su sección, tratado y sin votación.

### 4.3 Archivos

```mermaid
flowchart LR
  I[Iniciar subida] --> P[Partes de 5 MB]
  P --> U[Completar: unir y verificar]
  U --> T[Zona temporal]
  T -->|operación del punto| D[Carpeta definitiva y tabla Archivos]
  T -->|24 h sin uso| X[Se borra]
```

Los Word automáticos (punto, orden del día, acta, engrose) se generan con los datos vigentes: **no se guardan**.

La base y la carpeta no comparten transacción. El diseño debe permitir recuperarse de un fallo: se propone mover primero el archivo, confirmar después en la base y limpiar periódicamente los archivos sin registro. Los que se eliminan se borran del disco **después** de confirmar en la base.

### 4.4 Sobrescribir un calendario

Regenerar un año con "sobrescribir" **archiva** todo lo del año y empieza de cero, en una sola transacción:

1. Se crea una `Generacion` con el calendario anterior y un resumen.
2. Sesiones, puntos, votaciones, metadatos de archivos e historial pasan a tablas de archivo con su `GeneracionId`.
3. Se borran de las tablas activas, junto con los avisos de edición (que no se archivan).
4. Se crean el calendario nuevo, sin asuetos, y sus sesiones.

Como la llave de una sesión es su fecha, sin tablas aparte la sesión nueva chocaría con la archivada. Los archivos físicos no se mueven. No se tocan papelera, integrantes, catálogos, correo ni usuarios.

### 4.5 Usuarios y correo

- **Usuarios:** cada alta o cambio escribe `Usuarios` y una fila por acción en `BitacoraAccesos`, en la misma transacción. Los usuarios se desactivan; nunca se borran. La bitácora no se edita ni se borra. Siempre debe quedar un administrador activo (transacción serializable).
- **Correo:** cada envío deja una fila en `CorreosEnviados`, que no se edita. De los adjuntos se guardan nombre y tamaño.

## 5. Tablas

Convenciones de las tablas nuevas:

| Dato | Tipo |
|---|---|
| Identificador UUID | `uniqueidentifier` |
| Fecha de sesión | `date` |
| Momento | `datetimeoffset` (la API los entrega en UTC) |
| Id de catálogo | `nvarchar(100)` |
| Autoría (`CreadoPor`, `ModificadoPor`, `MovidoPor`) | `nvarchar(100)`, **sin llave foránea**: puede ser `ti:<clave>` o un identificador antiguo |
| Versión | `int`, empieza en 1; se usa como token de concurrencia |
| Texto con formato | `json`, hasta 200 000 caracteres |

**NN** = obligatorio. "Auditoría" = `Version`, `CreadoEn` y `ModificadoEn`.

### 5.1 Hechas (EF Core)

| Tabla | Llave | Contenido |
|---|---|---|
| `Catalogos` | `Catalogo`, `Id` | `Orden`, `Datos` (json con nombre y atributos) |
| `Sesiones` | `Fecha` | `Tipo`, `Celebrada`, `CelebradaEn`, `NumeroAncla`, `ListaCerrada`, `HoraInicio`, `HoraFin`, `FijosTratados`, `Asistentes`, `ActaBloques` (json), `CreadaEn`, `CreadaPor`, `Version` |
| `Calendarios` | `Anio` | `DiaSemana`, `Vacaciones` y `Asuetos` (json), `Version`, `ModificadoEn`, `ModificadoPor` |
| `Generaciones` | `Id` | `Anio`, `Calendario` y `Resumen` (json), `CreadoEn`, `CreadoPor` |
| `ArchivoSesiones` | `GeneracionId`, `Fecha` | Las mismas columnas que `Sesiones` |
| `Usuarios` | `Id` | `Expediente` (único), `Nombre`, `Correo` (único), `Rol`, `Activo`, auditoría con autoría |
| `BitacoraAccesos` | `Secuencia` | `Accion`, usuario afectado, `Antes` y `Despues` (json), autor, `Fecha` |

**Falta agregar:** `SecretarioEjecutivo` (json, copia congelada al celebrar; hoy solo el nombre) en `Sesiones` y `ArchivoSesiones`, y `Ausentes` (json) solo en `ArchivoSesiones`. El archivado actual del backend también deberá copiar estos campos y lo de la sección 5.6.

### 5.2 Órgano (pendiente)

**`Integrantes`** (máximo 5)

| Columna | Tipo | Reglas |
|---|---|---|
| `Id` | `uniqueidentifier` | PK |
| `Nombre` | `nvarchar(200)` | NN |
| `Email` | `nvarchar(254)` | NN, único sin distinguir mayúsculas |
| `Genero`, `Grado` | `nvarchar(100)` | NN, catálogos `generos` y `grados` |
| `Presidente` | `bit` | NN; índice único filtrado `WHERE Presidente = 1` |
| Auditoría | | Se listan en orden de alta |

**`SecretarioEjecutivo`** (una fila o ninguna): `Id` PK con `CHECK (Id = 1)`, `Nombre` NN, `Email`, `Genero` NN, `Version`, `ModificadoEn`.

**`Ausencias`**: PK (`SesionFecha`, `IntegranteId`), ambas FK con borrado en cascada. El borrado del integrante no altera una sesión celebrada, que lee su copia congelada.

### 5.3 Puntos (pendiente)

**`Puntos`**. Se propone **una sola tabla** para puntos y papelera: cambiar de lugar es actualizar la fila, y archivos e historial conservan su llave.

| Columna | Tipo | Reglas |
|---|---|---|
| `Id` | `uniqueidentifier` | PK |
| `SesionFecha` | `date` | FK a `Sesiones` sin cascada; `NULL` = en la papelera |
| `Motivo` | `varchar(20)` | `pendiente`, `eliminado` o `borrador`; `NULL` = en una sesión |
| `SesionOrigen` | `date` | Solo en papelera; **sin FK**; `NULL` en un borrador |
| `MovidoEn`, `MovidoPor` | | Solo en papelera |
| `Seccion` | `nvarchar(100)` | NN, catálogo `secciones` |
| `Remitente` | `nvarchar(100)` | Catálogo `remitentes`; `NULL` solo en borrador |
| `ContenidoDoc`, `AcuerdoDoc` | `json` | NN; `AcuerdoDoc` vacío si la sección no lleva acuerdo |
| `Plantilla` | `nvarchar(100)` | NN, catálogo `plantillasActa` |
| `IntroDoc`, `PuenteDoc` | `json` | NN |
| `BloquesActa`, `ConsiderandosFijos` | `json` | NN, listas; `[]` por omisión |
| `NombreCarpeta` | `nvarchar(100)` | Opcional |
| `Confidencial` | `bit` | NN |
| `OrigenAG` | `bit` | NN, 0 por omisión: se registró desde Asuntos generales |
| `Orden` | `int` | Posición en su sesión y sección; `NULL` en borrador |
| `Tratado` | `bit` | NN, **1 por omisión** |
| `EngroseEnviado`, `EngroseEnviadoEn` | `bit`, `datetimeoffset` | 0 por omisión |
| `CreadoPor` y auditoría | | |

- `CHECK`: en sesión (`SesionFecha` con valor, `Motivo`, `SesionOrigen`, `MovidoEn` y `MovidoPor` nulos, `Remitente` y `Orden` con valor) **o** en papelera (`SesionFecha` nula; `Motivo`, `MovidoEn` y `MovidoPor` con valor).
- Índice (`SesionFecha`, `Seccion`, `Orden`), **no único**: hay huecos y los reordenamientos intercambian posiciones.
- Índice filtrado (`MovidoEn`) `WHERE SesionFecha IS NULL`.

**`Votaciones`** (0 o 1 por punto): `PuntoId` PK y FK en cascada; `Voto`, `Votacion`, `Estado`, `Conocimiento` (`nvarchar(100)`, catálogos `tiposVoto`, `tiposVotacion`, `estadosVoto`, `tiposConocimiento`); `Precision`, `Complemento`, `TextoManual` (`nvarchar(max)`, hasta 20 000). Un punto con acuerdo usa los tres primeros; un informe, `Conocimiento`.

**`VotacionQuorum`**: PK (`PuntoId`, `IntegranteId`); `Posicion` `int` NN (conserva el orden); FK a `Votaciones` en cascada y a `Integrantes` **sin** cascada. Antes de borrar un integrante, la API lo quita de las votaciones no celebradas y de la papelera; si figura en una celebrada, la llave también lo impide.

**`AvisosEdicion`** (0 o 1 por punto): `PuntoId` PK y FK en cascada, `Remitente` NN, `Diff` (json) NN, `Version`, `CreadoEn`, `CreadoPor`. Su sesión es la del punto.

**`HistorialPuntos`**: `Id` PK, `PuntoId` FK en cascada, `Accion` (`varchar(20)`: `creado`, `editado`, `trasladado`, `eliminado`), `Detalle` (json), `CreadoEn`, `CreadoPor`, `Autor` (`nvarchar(200)`, nombre en ese momento). Índice (`PuntoId`, `CreadoEn`).

### 5.4 Archivos (pendiente)

**`Archivos`**

| Columna | Tipo | Reglas |
|---|---|---|
| `Id` | `uniqueidentifier` | PK; también es el nombre físico |
| `PuntoId` | `uniqueidentifier` | FK, en cascada |
| `Nombre` | `nvarchar(255)` | NN, nombre original (al renombrar, máximo 200) |
| `Tipo` | `nvarchar(255)` | NN, tipo MIME |
| `Tamano` | `bigint` | NN, hasta 100 MB |
| `Ruta` | `nvarchar(260)` | Carpeta relativa; `NULL` si es suelto |
| `Orden` | `int` | NN |
| `Informativo` | `bit` | NN, 0 por omisión |
| `Sha256` | `binary(32)` | Opcional, propuesto |
| `CreadoEn`, `CreadoPor` | | |

Máximo 30 por punto (lo valida la API). Índice (`PuntoId`, `Orden`).

**`Subidas`** (temporal, 24 h): `Id` PK, `Nombre`, `Tipo`, `Tamano`, `Ruta`, `TamanoParte`, `Estado` (`iniciada`, `completada`, `usada`), `CreadoPor`, `CreadoEn`, `VenceEn` (índice). **`SubidaPartes`**: PK (`SubidaId`, `Numero`), FK en cascada, `Tamano`, `RecibidaEn`.

### 5.5 Correo (pendiente)

| Tabla | Columnas |
|---|---|
| `ContactosCorreo` | `Id` PK, `Nombre` `nvarchar(200)`, `Correo` `nvarchar(254)` único, auditoría |
| `PlantillasCorreo` | `Id` PK, `Nombre` `nvarchar(200)` único, `Asunto` `nvarchar(300)`, `CuerpoDoc` json, auditoría |
| `ListasCorreo` | `Id` PK, `Nombre` `nvarchar(200)` único, `Correos` json (al menos uno), auditoría |
| `CorreosRemitentes` | `RemitenteId` PK (catálogo), `Correo` `nvarchar(254)`, auditoría |
| `CorreosEnviados` | `Id` PK, `SesionFecha` `date` (índice, **sin FK**: la sesión puede archivarse), `Para`, `Cc`, `Cco` json, `Asunto` `nvarchar(300)`, `CuerpoDoc` json, `Adjuntos` json (`{ nombre, tamano }`), `EnviadoEn`, `EnviadoPorId`, `EnviadoPorNombre`, auditoría |

### 5.6 Archivo de años anteriores (pendiente)

`ArchivoPuntos`, `ArchivoVotaciones` (el quórum, como json), `ArchivoArchivos` (metadatos) y `ArchivoHistorial`: las mismas columnas que sus tablas activas más `GeneracionId`, que va en la llave. FK a `Generaciones` sin cascada y **sin llaves hacia las tablas activas**.

## 6. Lo que no se guarda

Estos datos viajan al cliente, pero se calculan al leer. **No deben tener columna.**

| Dato | De dónde sale |
|---|---|
| `estado` y `enCurso` de la sesión | Fecha del servidor, `Celebrada` y `HoraInicio` |
| `numeroSesion` | Posición en su año y tipo, desde `NumeroAncla` si existe |
| `numero` del punto (`PLE/001`) | Orden del catálogo de secciones, puntos fijos y `Orden` |
| Puntos fijos (orden del día, actas, asuntos generales) | Catálogo `puntosFijos` y sesiones celebradas; solo se guarda su marca en `FijosTratados` |
| `contenido`, `acuerdo`, `cuerpo` | Texto plano de los documentos |
| `textoVotacion`, `acuerdoLineas`, `engrose` | Votación, catálogos e integrantes (o la copia congelada) |
| `tratamiento` del integrante | Género y grado |
| Número de un archivo y documentos Word automáticos | Datos vigentes |
| Categoría de un punto | Su remitente |

## 7. Catálogos

Son datos en `Catalogos`, no tablas propias. Los atributos llevan reglas (por ejemplo, si una sección exige acuerdo). No se proponen llaves foráneas hacia ellos: la API valida y los registros anteriores pueden conservar un id retirado.

Existen: `secciones`, `categorias`, `remitentes`, `tiposSesion`, `puntosFijos`, `tiposVoto`, `tiposVotacion`, `estadosVoto`, `tiposConocimiento`, `plantillasActa`, `tiposBloqueActa`, `textosActa`, `considerandosFijos`, `generos` y `grados`. Valores: `src/Sigep.Data/Semillas/catalogos.json` en `SIGEP-bk`.

## 8. Reglas para el diseño

- **Concurrencia:** las ediciones con formulario envían la `Version` que leyeron; si no coincide, se rechazan (`CONFLICTO`).
- **Transacciones:** cada operación se aplica completa o no se aplica. El final de una sección (`MAX(Orden) + 1`) y los límites (5 integrantes, 30 archivos) deben protegerse de peticiones simultáneas.
- **Confidencialidad:** el lector nunca recibe el contenido de un punto confidencial ni los puntos de una lista abierta. Lo aplica la API, por lo que nadie debe leer las tablas directamente con cuentas de usuario final.
- **Búsqueda:** collation `Modern_Spanish_100_CI_AI` (sin distinguir mayúsculas ni acentos).
- **Permisos:** se propone que la cuenta del API no pueda alterar el esquema; las migraciones se aplican con otra.

## 9. Por definir

| # | Tema | Afecta a |
|---|---|---|
| 1 | Versión de SQL Server en QA y producción. Sin la 2025, `json` pasa a `nvarchar(max)` con `CHECK (ISJSON(...) = 1)` | Todas las tablas con json |
| 2 | Volumen: puntos por sesión, tamaño de adjuntos y años a conservar | Índices, disco y respaldos |
| 3 | Ubicación y respaldo de la carpeta de archivos, coordinado con el de la base | `Archivos` |
| 4 | Conservación legal de actas, bitácora e historial | Archivo y depuración |
| 5 | Vaciado de la papelera | `Puntos` |
| 6 | Consulta y restauración de años archivados | Tablas de archivo |
| 7 | Al sobrescribir un año, los correos quedan ligados solo a la fecha y aparecerían en la sesión nueva de esa fecha. Opción: agregar `GeneracionId` | `CorreosEnviados` |
| 8 | Contenido y envío real de avisos, engroses y correos | Correo |
| 9 | Auditoría de las operaciones de negocio (hoy solo hay historial de puntos y bitácora de accesos) | Tabla nueva |
| 10 | Permisos finos dentro del rol administrador | `Usuarios` |

## 10. Orden sugerido

1. Órgano: `Integrantes`, `SecretarioEjecutivo`.
2. Puntos: `Puntos`, `HistorialPuntos`, `AvisosEdicion` y sus tablas de archivo.
3. Celebración: `Ausencias`, `Votaciones`, `VotacionQuorum` y las columnas faltantes de sesión.
4. Archivos: `Archivos`, `Subidas`, `SubidaPartes` y `ArchivoArchivos`.
5. Correo.

Cada etapa es una migración que se revisa antes de aplicarse.
