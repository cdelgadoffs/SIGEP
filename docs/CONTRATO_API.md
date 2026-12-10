# Contrato del API (v1)

Fuente de verdad de lo que `services/LocalAPI/` simula y `services/ServerConnection/` consume. Es lo que implementa el backend. Cualquier cambio se hace **aquí primero**.

Todas las operaciones son asíncronas. Los datos viajan como JSON. Los errores tienen siempre la forma `{ codigo, mensaje }` (`services/ApiError.js`).

## Convenciones

- Todos los timestamps son ISO 8601 UTC, asignados por el **servidor**.
- Todo registro modificable lleva `version` (entero, empieza en 1, +1 en cada cambio). Se usa para detectar conflictos.
- El **reloj del servidor** define "hoy". El cliente nunca decide estados.
- Los datos **derivados** (`estado`, `numeroSesion`) no se guardan: se calculan al leer.
- La **identidad** sale del token que valida el servidor y el **rol** lo decide el servidor (su base o su configuración), nunca el cliente ni un encabezado enviado por él.

## Modelo

### Sesión
| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | Fecha `YYYY-MM-DD`. Es la identidad natural: **una sesión por fecha**. |
| `tipo` | string | `id` del catálogo `tiposSesion` (`ordinaria` · `extraordinaria`). Hecho persistido; las sesiones anteriores al campo se leen como `ordinaria`. Las ordinarias salen del calendario; las extraordinarias se crean una a una (`crearSesionExtraordinaria`). |
| `numeroSesion` | int \| null | Derivado. Consecutivo oficial **dentro de su año** (el de `id`) **y de su tipo**: reinicia en 1 cada año y las extraordinarias llevan su propia cuenta, sin avanzar la de las ordinarias. Avanza en `celebrada`, `proxima` y `pendiente`; una `no-celebrada` no tiene número (`null`) ni consume uno. Si alguna sesión del mismo año y tipo tiene `numeroAncla`, la cuenta continúa desde ese valor a partir de esa sesión (ver "Ajuste del número de sesión"). |
| `numeroAncla` | int \| null | Hecho persistido (solo en el servidor; no se entrega al cliente): el número que el administrador fijó para esta sesión. Las sesiones posteriores del mismo año y tipo continúan la cuenta desde él. |
| `estado` | string | Derivado. `celebrada` · `proxima` · `no-celebrada` · `pendiente`. |
| `celebrada` | bool | Hecho persistido. |
| `celebradaEn` | string \| null | Timestamp. |
| `asistentes` | `{ integranteId, nombre, tratamiento, presidente, presente }[]` \| null | Hecho persistido al celebrar (ver "Asistencia a la sesión"); `null` si no está celebrada. |
| `horaInicio` | string \| null | Hecho persistido: timestamp (ISO) en que comenzó la celebración (`comenzarSesion`). |
| `horaFin` | string \| null | Hecho persistido: timestamp (ISO) en que terminó la celebración; la fija `celebrarSesion`. |
| `enCurso` | bool | **Derivado.** `horaInicio` fijada y sesión aún no celebrada. |
| `listaCerrada` | bool | Hecho persistido: el registro de puntos de la sesión está cerrado (ver "Lista cerrada"). Empieza en `false`. |
| `actaBloques` | `{ [clave]: Documento }` \| null | Hecho persistido: los bloques del acta que el administrador editó a mano (ver "Acta editable"). Solo se entrega al `administrador` y con la sesión celebrada; para los demás es `null`. |
| `version` | int | |

Reglas de `estado` (con la fecha de hoy del servidor, entre sesiones ordenadas por `id`):
`celebrada` si `celebrada`; `proxima` si es la primera con `id >= hoy` y no celebrada; `no-celebrada` si `id < hoy` y no celebrada; `pendiente` en cualquier otro caso.

### Calendario
Un calendario por año: es el dato a partir del cual se generan las sesiones ordinarias.

| Campo | Tipo | Notas |
|---|---|---|
| `anio` | int | Identidad natural: **un calendario por año**. |
| `diaSemana` | int | 1 (lunes) … 5 (viernes): día de las sesiones ordinarias. |
| `vacaciones` | `{ inicio, fin }[]` | Periodos `YYYY-MM-DD`, con `inicio <= fin`. |
| `asuetos` | `{ fecha, destino }[]` | `fecha`: día de sesión del año que se reprograma (debe caer en `diaSemana`); `destino`: el día anterior o el siguiente (`fecha ± 1`). Una entrada por `fecha`. Se administran **solo** con `agregarAsueto` y `quitarAsueto`; no se mandan al generar. |
| `version`, `modificadoEn`, `modificadoPor` | | Control de versiones y autoría, del servidor. |

Generación de fechas (regla del servidor): desde el primer `diaSemana` del año, una fecha cada 7 días hasta terminar el año. Una fecha dentro de unas vacaciones se omite; si tiene asueto se usa su `destino`, que a su vez se omite si cae en vacaciones.

### Punto
| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | Asignado por el servidor (UUID). |
| `sesionId` | string | Sesión a la que pertenece. Obligatorio. |
| `seccion` | string | `id` de un elemento del catálogo `secciones`. |
| `remitente` | string | `id` de un elemento del catálogo `remitentes`. |
| `contenidoDoc` | `Documento` | Texto con formato del punto de acuerdo o del informe. Obligatorio: su texto plano no puede estar vacío (ver "Documento"). |
| `acuerdoDoc` | `Documento` | Texto con formato del acuerdo. Obligatorio (texto plano no vacío) si la sección tiene `requiereAcuerdo: true`; si no, se guarda vacío. |
| `contenido` | string | **Derivado.** Texto plano de `contenidoDoc` (un párrafo por línea). Máx. 20 000 caracteres. Es lo que leen las listas, el orden del día y los textos derivados. |
| `acuerdo` | string | **Derivado.** Texto plano de `acuerdoDoc` (un párrafo por línea). Máx. 20 000. |
| `plantilla` | string | `id` del catálogo `plantillasActa`. Por omisión, la `plantillaPorOmision` de su sección o, sin ella, la primera. |
| `introDoc`, `puenteDoc` | `Documento` | Fundamento y frase puente de la hoja del punto (se usan según la plantilla). Por omisión, los textos `intro` y `puente` del catálogo `textosActa`. |
| `bloquesActa` | `BloqueActa[]` | Secciones adicionales de la hoja: `{ id, tipo, titulo?, doc }`. `tipo` es un `id` de `tiposBloqueActa`; `titulo` solo en `personalizada`. Por omisión, los bloques de la plantilla (con `doc` vacío). |
| `considerandosFijos` | `{ id, doc }[]` | Considerandos que el catálogo `considerandosFijos` trae por omisión en todo punto **nuevo** (copia editable de su texto; quitar uno es quitarlo de la lista). Se muestran y se escriben solo si la plantilla del punto lleva `considerandosFijos: true`, dentro del bloque `considerando` (antes de lo que escriba el usuario) y con el ordinal continuo (PRIMERO, SEGUNDO…, que se recorre al quitar uno). Los puntos anteriores a la versión 32 no los tienen (`[]`): no se agregan retroactivamente. |
| `confidencial` | bool | |
| `archivos` | `Archivo[]` | Metadatos de los archivos adjuntos (ver "Archivo"). |
| `orden` | int | Posición dentro de su (sesión, sección), 1…n (ver "Orden"). |
| `tratado` | bool | Marca de la celebración: el punto se da por tratado (aprobado). **Empieza en `true`**: todo punto nuevo o reintegrado de la papelera se considera aprobado por defecto y se desmarca los que no lo estén (los desmarcados pueden retirarse y los que queden sin tratar al celebrar pasan a la papelera como pendientes). Los puntos fijos también empiezan marcados. Solo cambia con `marcarPunto` y `marcarPuntos`. |
| `engroseEnviado` | bool | Hecho persistido: el engrose del punto ya se envió (`enviarEngrose`). Empieza en `false`. |
| `engroseEnviadoEn` | string \| null | Timestamp del último envío. |
| `numero` | int | **Derivado.** Posición del punto en el orden del documento de su sesión, empezando en 1 (ver "Numeración y puntos fijos"). Todo `Punto` que el API devuelve lo lleva. |
| `fijo` | bool | **Derivado.** `true` en los puntos autogenerados (no se guardan como puntos; ver abajo). |
| `clave` | string | **Derivado.** Solo en puntos fijos: su identificador dentro de la sesión (`orden-dia`, `acta-anterior`, `acta-auto-<fecha>`, `asuntos-generales`); es la última parte de su `id`. Permite al cliente reconocerlos sin interpretar el `id`. |
| `encabezado` | bool | **Derivado.** Solo en puntos fijos que funcionan como título de una sección (cuentan en la numeración, pero no son puntos a tratar). |
| `version` | int | |
| `creadoPor`, `creadoEn`, `modificadoEn` | string | Autoría y fechas, del servidor. |

### Documento (texto con formato)

Un `Documento` es un **documento ProseMirror/TipTap en JSON** (`{ type: 'doc', content: [...] }`), no un texto con marcas. Es la forma estable de guardar texto con formato: estructurada, validable y sin analizar cadenas.

- **Nodos permitidos:** `doc`, `paragraph` (atributos opcionales `textAlign`: `left`, `center`, `right`, `justify`, y `sangria`: entero de 0 a 6, niveles de sangría de bloque de 1,27 cm cada uno, 0 por omisión; y `continuacion`: booleano, `false` por omisión; un párrafo de **continuación** es una línea más del ítem anterior —se crea con Shift + Enter—, no es un ítem nuevo (no lleva ordinal ni cuenta en `acuerdoLineas`), se une al texto del ítem anterior y tiene su propia sangría; el nodo `hardBreak` sigue admitido para los documentos anteriores), `text`, `hardBreak`, `orderedList`, `listItem`, `table`, `tableRow`, `tableHeader`, `tableCell` (atributos `colspan`, `rowspan`, `colwidth`, `align`). **Marcas permitidas:** `bold`, `italic`, `oculto` (texto marcado para ocultar en la versión pública) y `fontSize` (atributo `size`, ej. `"18px"`). Cualquier otro nodo, marca o atributo → `VALIDACION`.
- **Límites:** profundidad máxima 12; tamaño serializado máximo 200 000 caracteres; texto plano máximo 20 000.
- **Texto plano derivado:** los párrafos de nivel superior, de las listas y de las celdas se unen con `\n` (las celdas de una fila, con tabulador); `hardBreak` es un `\n`.
- **Ítems del acuerdo:** para `acuerdoLineas` y para los prefijos ÚNICO/PRIMERO…, cada **párrafo de nivel superior con texto** es un ítem (las listas y las tablas no cuentan como ítems). El ítem *k* de `acuerdoLineas` corresponde al *k*-ésimo párrafo de nivel superior con texto.
- **Entrada tolerante:** `crearPunto` y `editarPunto` aceptan `contenido` / `acuerdo` en texto plano en lugar de `contenidoDoc` / `acuerdoDoc` (un párrafo por línea); si llegan ambos, gana el documento. El servidor siempre guarda y devuelve documentos.
- **Migración:** los puntos anteriores (con `contenido` / `acuerdo` en texto) se convierten a documentos y se completan los campos de la hoja con sus valores por omisión.

### Archivo
| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | Asignado por el servidor. |
| `nombre` | string | Nombre original del archivo. |
| `tipo` | string | Tipo MIME. |
| `tamano` | int | Bytes. |
| `orden` | int | Posición de adjuntado dentro del punto (la asigna el servidor; los archivos sueltos se pueden reordenar con `reordenarArchivos`; los de carpeta conservan el de adjuntado). |
| `numero` | int | **Derivado.** Número del archivo en las salidas (ver "Numeración de los archivos"). |
| `informativo` | bool \| ausente | Archivo adjuntado solo como información desde la page Sesión (ver "Archivos informativos"). |
| `ruta` | string \| ausente | Carpeta relativa en la que estaba el archivo al adjuntarlo, **sin** el nombre del archivo (por ejemplo `Anexos/2024`; la primera parte es la carpeta que se eligió). Ausente en un archivo suelto. |
| `creadoEn`, `creadoPor` | string | Del servidor. |

`Punto.archivos` es `Archivo[]`. Reglas, todas del servidor (los valores se editan en `LocalAPI/reglas.js` y en el backend):
- Máximo **100 MB por archivo** y **30 archivos por punto**.
- Tipos permitidos: PDF, Word (`.doc`, `.docx`), Excel (`.xls`, `.xlsx`) e imágenes (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`). Cualquier otro → `ARCHIVO_INVALIDO`.
- **Carpetas:** `crearPunto` y `adjuntarArchivos` reciben cada archivo como un binario suelto o como `{ archivo, ruta }` (el cliente arma la `ruta` al elegir una carpeta o al arrastrarla; se conserva la estructura de subcarpetas). Cada archivo de la carpeta cuenta para los límites de arriba. La `ruta` se normaliza (`\` → `/`, sin `/` inicial ni final) y se rechaza con `ARCHIVO_INVALIDO` si contiene `..` o tramos vacíos, tiene más de 8 niveles o más de 260 caracteres. Un mismo nombre puede repetirse en carpetas distintas. Si un lote supera algún límite se rechaza completo (no se adjunta nada).
- **Numeración de los archivos (derivada, `Archivo.numero`):** los archivos automáticos y los **sueltos** (sin `ruta`) llevan una sola secuencia, en este orden: primero los automáticos (el Word del punto, o el del orden del día o el acta en los puntos fijos) y después los sueltos por `orden`; empieza en el `primerNumeroArchivo` de la sección del punto (1 por omisión; **2 en Tomas de nota/Licencias**, para reservar el 1 a un documento nuevo que se agregará después). Los archivos **de una carpeta** se numeran del 1 al n **dentro de su carpeta**, por `orden`. Los archivos de un punto se devuelven en ese orden: automáticos, sueltos y luego cada carpeta (por nombre). El Word automático del punto lleva el número en su nombre (`02-Punto de acuerdo_PLE006.docx`); en el ZIP de archivos de sesión cada archivo adjunto lleva su número como prefijo (`03-Oficio.pdf`, `Anexos/01-uno.pdf`).
- **Archivos informativos:** `adjuntarArchivos(puntoId, archivos, { informativo: true })` marca los archivos como `informativo`. Siguen las reglas de siempre (tipos, 100 MB, cuentan para el máximo de 30, solo con la sesión abierta, solo el administrador, `eliminarArchivo` los quita), pero **no participan en nada más**: no llevan `numero`, no entran en `reordenarArchivos`, no van en el ZIP de archivos de sesión ni se ofrecen para adjuntar a un correo, y la interfaz solo los muestra en la card del punto de la page Sesión, en una vista de solo lectura.
- El contenido binario nunca viaja dentro del `Punto`: se obtiene con `descargarArchivo`. El caché del cliente guarda solo los metadatos. En el servidor real los archivos se suben **por partes** y se descargan por rangos (ver "Subida y descarga de archivos en el servidor real").

**Archivos automáticos (derivados al leer, no se guardan).** Además de los archivos adjuntos, `listarPuntos` agrega al principio de `Punto.archivos` unos `Archivo` con `autogenerado: true` y un `origen`, que representan documentos que se **generan a partir de los datos** (nunca se guardan, así que siempre están al día y no hay nada que reemplazar):

| `origen` | En qué punto | Cuándo aparece | `nombre` | `id` |
|---|---|---|---|---|
| `punto` | Todo punto con hoja de acuerdo (secciones con `requiereAcuerdo`; no informes ni fijos; no los confidenciales ocultos) | Desde que se crea | `01-Punto de acuerdo_PLE002.docx` (el código sigue a `numero`) | `auto:punto:<puntoId>` |
| `ordenDia` | El punto fijo "Aprobación del orden del día" | Con la **lista cerrada** | `Orden del dia - SESIÓN ORDINARIA NÚMERO 3.docx` (o `Orden del dia - PROYECTO DEL ORDEN DEL DÍA.docx` si la sesión aún no tiene número) | `auto:ordenDia:<sesionId>` |
| `acta` | El punto fijo "Aprobación del acta" de la sesión ordinaria anterior y los de actas de extraordinarias | En cuanto la sesión referenciada está **celebrada** | `Acta - SESIÓN ORDINARIA NÚMERO TRES.docx` (número en letras mayúsculas) | `auto:acta:<sesionId referenciada>` |

Llevan `tipo` Word, `tamano: null` y `creadoPor: 'sistema'`. **No se pueden quitar** ni se cuentan en el máximo de 30 archivos. `descargarArchivo` no los sirve (el servidor real tendrá que generarlos al enviarlos por correo): la interfaz los **construye en el cliente** con los constructores de documentos (`utils/puntoAcuerdo.js`, `ordenDia.js`, `actaSesion.js`) usando los datos vigentes, y por eso `adjuntarArchivos`, `eliminarArchivo`, `renombrarArchivo` y el adjuntar al correo los ignoran (su nombre se deriva y no se renombra).

### Integrante

Persona que integra el Pleno (el quórum). Máximo **5**. No es una sesión ni un punto: es un dato del órgano.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | Asignado por el servidor (UUID). |
| `nombre` | string | Obligatorio, máx. 200. |
| `email` | string | Obligatorio, formato válido, **único** entre integrantes (sin distinguir mayúsculas). |
| `genero` | string | `id` del catálogo `generos`. |
| `grado` | string | `id` del catálogo `grados`. |
| `presidente` | bool | A lo sumo **uno** en todo el Pleno: marcar a un integrante como presidente se lo quita al anterior, en la misma operación. |
| `tratamiento` | string | **Derivado.** Artículo del género + título del grado según el género (`el licenciado`, `la maestra`…). Nunca se guarda. |
| `version`, `creadoEn`, `modificadoEn` | | Control de versiones y fechas, del servidor. |

### Secretario ejecutivo del Pleno (SEPLE)

Registro **único** (puede no existir). No cuenta en el quórum ni en los votos.

| Campo | Tipo | Notas |
|---|---|---|
| `nombre` | string | Obligatorio, máx. 200. |
| `email` | string | Opcional; si se indica, formato válido. |
| `genero` | string | `id` del catálogo `generos`. |
| `version`, `modificadoEn` | | Del servidor. |

### Numeración y puntos fijos

El **orden del documento** de una sesión es: las secciones en el orden de su catálogo; dentro de cada sección, primero los puntos fijos (en el orden de su catálogo) y después los puntos del administrador por `orden`. El `numero` de cada punto es su posición en ese orden (1…N), **contando también los confidenciales y los fijos**. Se calcula al leer: nunca se guarda, y cambia solo si el orden cambia (crear, eliminar, mover, cambiar de sección). El cliente lo presenta como `PLE/001`.

**Puntos fijos (autogenerados).** Los define el catálogo `puntosFijos`; el servidor los agrega a `listarPuntos` de cada sesión ordinaria. En este proyecto:

| `id` del catálogo | Sección | Texto | Condición |
|---|---|---|---|
| `orden-dia` | `actas` | "Aprobación, en su caso, del orden del día." | Siempre |
| `acta-anterior` | `actas` | "Aprobación, en su caso, del acta de la sesión ordinaria del {fecha}." | Solo si la sesión anterior ya fue celebrada (`{fecha}`: la de esa sesión, "7 de octubre de 2026") |
| `asuntos-generales` | `asuntos-generales` | "Asuntos generales." | Siempre (es `encabezado`) |

Cada fila del catálogo lleva `tipos: string[]` (ids de `tiposSesion` en los que aplica; sin el atributo, todos). Hoy `orden-dia` aplica a ambos tipos; `acta-anterior` y `asuntos-generales`, solo a `ordinaria`: **una sesión extraordinaria solo lleva "Aprobación, en su caso, del orden del día."** Para `acta-anterior`, "la sesión anterior" es la **ordinaria** anterior (las extraordinarias no cuentan).

**Actas de sesiones extraordinarias (`acta-auto-<fecha>`).** Además de las filas del catálogo, a cada sesión **ordinaria** se le agrega un punto fijo "Aprobación, en su caso, del acta de la sesión extraordinaria del {fecha}." por cada extraordinaria **celebrada** que cumpla, con `f` la fecha de la extraordinaria, `S` la de la sesión y `A` la de la ordinaria anterior (si no hay, `S` menos 7 días):
- si `f + 1 día = S`: no se incluye (su acta aún no está lista);
- si no, si `f + 1 día = A`: se incluye cuando `f < S` (su acta no alcanzó a la sesión anterior);
- en cualquier otro caso se incluye cuando `A < f < S`.

Son `fijo: true` de la sección `actas` (sin `encabezado`), con `id` `fijo:<sesionId>:acta-auto-<fecha>`; van después del punto `acta-anterior` (o del orden del día si ese no aplica), ordenados por fecha, y llevan el mismo `textoVoto` que `acta-anterior`. Se marcan como tratados como cualquier fijo.

- El `id` de un punto fijo es `fijo:<sesionId>:<id del catálogo>`. Siempre ocupan el primer lugar de su sección y **no se pueden editar, eliminar, mover ni adjuntarles archivos** (`VALIDACION`).
- Sí se pueden marcar como tratados (`marcarPunto`, `marcarPuntos`); el servidor guarda esa marca en la sesión. Un `encabezado` no se marca.
- Los fijos nunca existen como registros en el almacén de puntos: se generan al leer.

### Lista cerrada

Cada sesión tiene un registro de puntos que el administrador puede **cerrar** (`listaCerrada: true`) para congelar el orden del día antes de celebrar. Reglas del servidor:

- Con la lista cerrada **no se pueden crear, editar, eliminar ni mover puntos** (`LISTA_CERRADA`). La excepción son las secciones del catálogo con el atributo `admiteConListaCerrada: true` (hoy `asuntos-generales`), donde **sí se pueden crear** puntos; editarlos, eliminarlos y moverlos sigue prohibido. Adjuntar y quitar archivos, y marcar puntos como tratados, siguen permitidos.
- **El `lector` solo ve los puntos de una sesión cuando su lista está cerrada.** Mientras esté abierta, el servidor no se los entrega: `listarPuntos(sesionId)` responde `[]` (también los puntos fijos), `descargarArchivo` de un archivo de esa sesión responde `NO_AUTORIZADO` y `listarHistorialPunto` de uno de sus puntos responde `[]`. Vale para toda sesión no celebrada, ordinaria o extraordinaria (las celebradas siempre tienen la lista cerrada). Se calcula al leer: si el administrador reabre la lista, los lectores dejan de verla otra vez. La papelera (global) no cambia. El `administrador` lo ve siempre.
- La lista se puede **reabrir** mientras la sesión no esté celebrada. Una sesión celebrada es inmutable (`SESION_CELEBRADA`).
- **No se puede celebrar una sesión con la lista abierta** (`LISTA_ABIERTA`).

### Avisos de edición (notificar cambios a los remitentes)

Cuando el administrador edita un punto, queda pendiente avisar de ese cambio al remitente del punto. Es un dato de la sesión (persistido por el API), no estado de interfaz.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | Es el `id` del punto: **un aviso por punto**. Editar otra vez el mismo punto **reemplaza** su aviso. |
| `sesionId`, `puntoId` | string | Sesión y punto editado. |
| `remitenteId` | string | `id` del catálogo `remitentes`: a quién se avisa (el remitente que el punto tiene tras la edición). |
| `numero` | int \| null | **Derivado al leer**: el número del punto en el orden del documento (la interfaz lo presenta como `PLE/nnn`). |
| `diff` | objeto | Resumen del cambio, calculado por el API comparando el texto plano de antes y de después (contenido + acuerdo): `{ tipo: 'agregado', fragmento }`, `{ tipo: 'eliminado', fragmento }`, `{ tipo: 'modificado', fragmentoAnterior, fragmento }` o `{ tipo: 'modificado', fragmento: '' }` si el texto no cambió (por ejemplo, solo archivos). Compara por palabras: recorta el prefijo y el sufijo comunes y lo que queda es el cambio. |
| `version`, `creadoEn`, `creadoPor` | | Del servidor. |

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `listarAvisosEdicion(sesionId)` | id de sesión | `AvisoEdicion[]` (por antigüedad). Solo el administrador los ve: para los lectores es `[]`. | — |
| `enviarAvisoEdicion(id)` | id del aviso | — (el aviso desaparece) | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SIN_CORREO_REMITENTE` |
| `descartarAvisoEdicion(id)` | id del aviso | — | `NO_AUTORIZADO`, `NO_ENCONTRADO` |

- **Se crean** dentro de `editarPunto`, en la misma transacción que guarda el punto. Crear, mover, marcar o adjuntar no generan aviso.
- **`enviarAvisoEdicion`** exige que el remitente tenga correo vinculado (`CorreoRemitente`); si no, `SIN_CORREO_REMITENTE`. **El prototipo solo simula el envío** (espera un momento y elimina el aviso; no crea nada en Enviados): el contenido del correo está por definirse con el usuario y el servidor real lo mandará.
- **No se puede cerrar la lista** de una sesión con avisos pendientes: `establecerListaCerrada(id, true)` → `AVISOS_PENDIENTES`. Hay que enviarlos o descartarlos antes.
- **Limpieza:** eliminar un punto, eliminar una sesión extraordinaria o regenerar el calendario con "sobrescribir" elimina los avisos de los puntos afectados (no se archivan: son notificaciones, no datos del acta).

### Historial de un punto

Cada cambio importante de un punto queda registrado por el servidor como un evento. Es un dato del API (persistido, de solo lectura para el cliente): los eventos **los crea el propio servidor**, en la misma transacción que el cambio, nunca el cliente.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | Del servidor. |
| `puntoId` | string | Punto al que pertenece. |
| `accion` | string | `creado` · `editado` · `trasladado` · `eliminado`. Por ahora solo estas; se sumarán más cuando haya más elementos relativos al punto. |
| `detalle` | objeto \| null | `editado`: el mismo resumen `diff` de los avisos de edición. `trasladado`: `{ origenId, destinoId }` (ids de sesión). `creado` y `eliminado`: `null`. |
| `creadoEn`, `creadoPor` | | Del servidor (fecha y id del usuario). |
| `autor` | string \| null | Nombre del usuario al momento del evento (`null` en el evento sintético). |

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `listarHistorialPunto(puntoId)` | id de un punto de trabajo (en una sesión o en la papelera) | `EventoPunto[]`, del más reciente al más antiguo | `NO_ENCONTRADO` |

- Se registran en `crearPunto`, `editarPunto`, `trasladarPunto` y `eliminarPunto`. Retirar, restaurar, mover de orden, adjuntar, votar y marcar como tratado **no** generan evento por ahora.
- **Evento sintético:** un punto sin evento `creado` (anterior al historial) entrega uno con `id` `sintetico:<puntoId>`, tomado de `creadoEn` y `creadoPor` del punto, para que el historial nunca quede en blanco.
- Los **puntos fijos** no tienen historial propio (son derivados): `[]`. Un punto confidencial devuelve `[]` a quien no puede verlo.
- **Ciclo de vida:** el historial vive con el punto. La papelera lo conserva (el punto sigue existiendo); regenerar el calendario con "sobrescribir" lo archiva junto con el punto; eliminar una sesión extraordinaria borra el de sus puntos.

### Orden
- `Punto.orden`: entero (1…n) dentro de cada (`sesionId`, `seccion`). Al crear un punto queda **al final** de su sección. `listarPuntos` devuelve ordenado por `orden`.
- No tiene que ser contiguo tras eliminar; `reordenarPuntos` lo reescribe a 1…n.
- Solo cambian de `version` y `modificadoEn` los puntos cuyo `orden` cambió.
- Si `editarPunto` cambia la `seccion` de un punto, queda **al final** de la nueva sección.
- Los puntos creados antes de existir `orden` reciben uno al actualizar la base, según su fecha de creación.

### Catálogos

Los catálogos de dominio son **datos, no código**: el API ofrece un mecanismo genérico y cada proyecto carga sus propias filas (semilla). El API valida contra lo que haya cargado y aplica los atributos sin saber qué significan. Así el motor es reutilizable entre proyectos.

El **orden** de cada catálogo es significativo: es el orden en que el cliente los presenta.

`listarCatalogos()` devuelve `{ [nombreCatalogo]: Item[] }`, donde cada `Item` es `{ id, nombre, ...atributos }`. En este proyecto:

| Catálogo | Atributos | Valores actuales |
|---|---|---|
| `secciones` | `soloPuntosFijos: bool` (opcional; la sección solo contiene puntos fijos: `crearPunto` y cambiar un punto a ella se rechazan con `VALIDACION`; hoy `actas`), `primerNumeroArchivo: number` (opcional; número del primer archivo en la numeración de los archivos de sus puntos, 1 por omisión; `tomas-de-nota-licencias` lleva 2, ver "Numeración de los archivos"), `plantillaPorOmision: string` (opcional; `id` de `plantillasActa` con que arranca un punto nuevo de esa sección; solo `tomas-de-nota-licencias` la lleva, con `proyecto`; sin ella, la primera plantilla), `requiereAcuerdo: bool`, `admiteConListaCerrada: bool` (solo `asuntos-generales`), `permiteCambiarSeccion: bool` (solo `asuntos-generales`: el formulario ofrece elegir la sección al crear), `excluidaDelActa: bool` (solo `asuntos-generales`: sus puntos no entran al acta), `sinTituloEnDocumento: bool` (`actas` y `asuntos-generales`: en el documento del orden del día no llevan encabezado de sección) | En este orden: `actas`, `proyectos-de-acuerdo`, `tomas-de-nota-licencias`, `informes` (false), `asuntos-generales` (todas las demás: true) |
| `categorias` | — | `pleno`, `comisiones`, `coordinaciones`, `unidades`, `secretarias` (Secretarías ejecutivas), `direcciones` (Direcciones generales) |
| `remitentes` | `categoria: string` (id de `categorias`) | Los 50 remitentes del órgano (Pleno, comisiones, coordinaciones, unidades, secretarías ejecutivas y direcciones generales, con su nombre completo; la lista está en la semilla). La categoría de un punto no se guarda: se deduce de su remitente |
| `tiposVoto` | `frase: string` (texto del voto en el resultado), `votosRequeridos: number` (si existe, el voto exige ese número de integrantes del quórum), `sinVotacion: bool` (no aplica tipo de votación), `admitePrecision: bool` | `unanimidad` (admite precisión), `mayoria-4` (1 voto), `mayoria-3` (2 votos), `retirar` (sin votación) |
| `tiposVotacion` | `admitePrecision: bool` | `economica`, `concurrente` (admite precisión) |
| `estadosVoto` | — | `aprueba`, `acuerda` |
| `plantillasActa` | `considerandosFijos: bool` (opcional; la plantilla muestra los considerandos fijos), `bloques: string[]` (ids de `tiposBloqueActa` que trae por omisión), `orden: string[]` (secciones de la hoja, en orden: `intro`, `bloques`, `puente`, `contenido`, `tituloAcuerdo`, `acuerdo`) | `introduccion` (`intro, bloques, puente, contenido, acuerdo`; bloque `considerando`), `proyecto` (`contenido, bloques, tituloAcuerdo, acuerdo`; bloques `antecedente`, `considerando`), `personalizada` (`bloques, contenido, acuerdo`; sin bloques) |
| `considerandosFijos` | `texto: string` | `reforma-judicial` (Decreto del 15 de septiembre de 2024) y `ley-organica` (Decreto del 20 de diciembre de 2024); `DB_VERSION` 32 |
| `tiposBloqueActa` | `titulo: string \| null` (encabezado en mayúsculas; `null` en `personalizada`, que lleva el suyo) | `considerando` ("CONSIDERANDO"), `antecedente` ("ANTECEDENTES"), `personalizada` |
| `textosActa` | `texto: string`, `negrita?: string` (primer tramo en negritas) | `intro` (fundamento del Pleno), `puente` ("Por lo anterior, se emite el siguiente:"), `contenido` (texto con que arranca un punto de acuerdo nuevo), `contenidoInforme` ("Informe ", con un espacio final para que el cursor quede separado, igual que `contenido`; `DB_VERSION` 33) |
| `tiposSesion` | — | `ordinaria`, `extraordinaria` |
| `tiposConocimiento` | `texto` (frase completa) o `textoBase` + `admiteComplemento: bool` | Para informes: `simple`, `extendido` |
| `generos` | `articulo: string` (`el`, `la`) | `masculino`, `femenino` |
| `grados` | `titulo: { [genero]: string }` (ej. `{ masculino: 'licenciado', femenino: 'licenciada' }`) | `licenciatura`, `maestria`, `doctorado` |

La precisión de un voto aplica solo cuando el tipo de voto **y** el tipo de votación elegidos admiten precisión (hoy: unanimidad + concurrente). 
### Votación de un punto

`Punto.votacion` es `null` o un objeto con ids de catálogo: para secciones con acuerdo, `{ voto, votacion, estado, quorum, precision }` (`quorum` es una lista de ids de `integrantes`); para informes, `{ conocimiento, complemento }`. Ambos admiten `textoManual` (texto que sustituye al generado). Operación `registrarVotacion(id, votacion)` (pasar `null` la borra), idempotente. Reglas del servidor:

- El punto debe estar **tratado** (`VALIDACION` si no), no ser fijo ni encabezado, y la sesión no estar celebrada. No depende de la lista cerrada. Cambia `version` solo si el valor cambia. Cambiar la sección del punto reinicia su votación.
- Los campos omitidos toman la primera opción del catálogo. Cada id debe existir. El quórum no repite integrantes y su tamaño es como máximo `votosRequeridos` del tipo de voto (0 si no tiene); puede estar incompleto.
- La `precision` solo se conserva si el tipo de voto **y** el de votación admiten precisión; el `complemento` solo si el tipo de conocimiento admite complemento.
- **Campos derivados al leer (no se guardan):** `acuerdoLineas` (`[{ prefijo, texto }]`, prefijos ÚNICO/PRIMERO/SEGUNDO…) y `textoVotacion` (texto oficial de la votación: el `textoManual` si existe, si no el generado con las reglas de PlenoLOCAL; con acuerdo único se fusiona al final del texto; con varios acuerdos termina en ":" en lugar de punto final; los puntos fijos usan el `textoVoto` del catálogo `puntosFijos`). Un punto confidencial llega a los lectores con `votacion: null`, `textoVotacion: null` y `acuerdoLineas: []`.
- **`engrose` (derivado al leer, no se guarda):** `{ parrafo, firmaPresidente: { nombre, cargo1, cargo2 }, firmaSecretario: { ... } }` para los puntos con hoja de acuerdo (no los fijos ni los confidenciales; `null` en los demás). El párrafo sale del texto `engrose` del catálogo `textosActa` (con `{votacion}`, `{tipo}` y `{fecha}` en letras) y la forma de votar de `Punto.votacion` (`fraseEngrose` de `tiposVoto`; mayoría: "con el voto en contra de…"; concurrente; retirar). **Antes de celebrar** los firmantes son el presidente y el secretario ejecutivo actuales; **al celebrar** se congelan (la copia de `asistentes` y `secretarioEjecutivo` de la sesión), así el engrose no cambia después. Falta el nombre → `<<presidente>>` / `<<secretario>>`.

### Operaciones del órgano (integrantes y SEPLE)

Lectura para cualquier usuario autenticado; escritura solo del administrador.

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `listarIntegrantes()` | — | `Integrante[]` (en orden de alta) | — |
| `crearIntegrante(datos)` | `{ nombre, email, genero, grado, presidente }` | `Integrante` | `NO_AUTORIZADO`, `VALIDACION`, `DUPLICADO`, `LIMITE_ALCANZADO` |
| `editarIntegrante(id, version, cambios)` | id, versión, campos a cambiar | `Integrante` | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `CONFLICTO`, `VALIDACION`, `DUPLICADO` |
| `eliminarIntegrante(id)` | id | — | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `EN_USO` |
| `obtenerSecretarioEjecutivo()` | — | `SecretarioEjecutivo` \| `null` | — |
| `guardarSecretarioEjecutivo(datos)` | `{ nombre, email, genero }` | `SecretarioEjecutivo` (lo crea o lo reemplaza) | `NO_AUTORIZADO`, `VALIDACION` |
| `eliminarSecretarioEjecutivo()` | — | — | `NO_AUTORIZADO` |

- Marcar `presidente: true` (al crear o editar) deja `presidente: false` en los demás, de forma atómica. Editar el presidente sin marcarlo lo deja sin presidente.
- Los integrantes son los únicos que pueden figurar en el `quorum` de una votación (ver "Votación de un punto"). Al **editar** un integrante, el texto de las votaciones que lo mencionan cambia solo (se deriva al leer). Al **eliminarlo**, se quita del quórum de las votaciones de las sesiones aún no celebradas; si figura en la votación de una sesión **ya celebrada** no se puede eliminar (`EN_USO`), para no alterar un acta.

### Correo (contactos, plantillas, listas y correo de los remitentes)

Datos del órgano que usa el panel de Email. No dependen de una sesión.

| Modelo | Campos | Notas |
|---|---|---|
| `ContactoCorreo` | `id`, `nombre`, `correo` | Nombre obligatorio (máx. 200); correo con formato válido y **único** entre contactos (sin distinguir mayúsculas). |
| `PlantillaCorreo` | `id`, `nombre`, `asunto`, `cuerpoDoc`, `cuerpo` | Nombre y asunto obligatorios; el cuerpo puede ir vacío. Nombre único. `cuerpoDoc` es un `Documento` (ver "Documento (texto con formato)"); `cuerpo` es el texto plano **derivado** al leer (nunca se guarda). |
| `ListaDestinatarios` | `id`, `nombre`, `correos` | Nombre único; al menos un correo; todos con formato válido y sin repetir. |
| `CorreoRemitente` | `remitenteId`, `correo` | Un correo por remitente del catálogo `remitentes` (el catálogo es de solo lectura, por eso va aparte). Es el correo al que se mandarán los engroses. |

| `CorreoEnviado` | `id`, `para`, `cc`, `cco`, `asunto`, `cuerpoDoc`, `cuerpo`, `adjuntos`, `sesionId`, `enviadoEn`, `enviadoPor` | Historial de lo enviado con `enviarCorreo` (lo que muestra la carpeta Enviados, **por sesión**). `sesionId` es la sesión en la que se envió (los correos anteriores a este campo no lo tienen y no pertenecen a ninguna sesión). `adjuntos` es `{ nombre, tamano }[]`: guarda los nombres, no los binarios. `enviadoPor` es `{ id, nombre }` del usuario del servidor. No se edita. `cuerpoDoc` es un `Documento`; `cuerpo` es su texto plano derivado (lo usan la vista previa de la lista y la búsqueda). |

Todos llevan `version`, `creadoEn` y `modificadoEn` del servidor.

### Operaciones de correo

Lectura para cualquier usuario autenticado; escritura solo del administrador.

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `listarContactosCorreo()` | — | `ContactoCorreo[]` (por nombre) | — |
| `crearContactoCorreo(datos)` | `{ nombre, correo }` | `ContactoCorreo` | `NO_AUTORIZADO`, `VALIDACION`, `DUPLICADO` |
| `eliminarContactoCorreo(id)` | id | — | `NO_AUTORIZADO`, `NO_ENCONTRADO` |
| `listarPlantillasCorreo()` | — | `PlantillaCorreo[]` (por nombre) | — |
| `crearPlantillaCorreo(datos)` | `{ nombre, asunto, cuerpoDoc }` (o `cuerpo` en texto plano) | `PlantillaCorreo` | `NO_AUTORIZADO`, `VALIDACION`, `DUPLICADO` |
| `eliminarPlantillaCorreo(id)` | id | — | `NO_AUTORIZADO`, `NO_ENCONTRADO` |
| `listarListasCorreo()` | — | `ListaDestinatarios[]` (por nombre) | — |
| `crearListaCorreo(datos)` | `{ nombre, correos }` | `ListaDestinatarios` | `NO_AUTORIZADO`, `VALIDACION`, `DUPLICADO` |
| `eliminarListaCorreo(id)` | id | — | `NO_AUTORIZADO`, `NO_ENCONTRADO` |
| `listarCorreosRemitentes()` | — | `CorreoRemitente[]` | — |
| `guardarCorreoRemitente(remitenteId, correo)` | id del remitente, correo (vacío lo quita) | `CorreoRemitente` \| `null` | `NO_AUTORIZADO`, `VALIDACION` |
| `listarCorreosEnviados()` | — | `CorreoEnviado[]` (el más reciente primero) | — |
| `enviarCorreo(datos)` | ver abajo | `CorreoEnviado` (ya guardado en el historial) | `NO_AUTORIZADO`, `VALIDACION`, `NO_ENCONTRADO`, `ARCHIVO_INVALIDO`, `SESION_CELEBRADA`, `SESION_VENCIDA`, `SESION_NO_PROXIMA` |

- **`enviarCorreo`:** `datos = { sesionId, para, cc, cco, asunto, cuerpoDoc, archivosPunto, archivosExternos }`. **`sesionId` es obligatorio y la sesión debe ser la próxima** (`proxima`, la azul: la que se está preparando o celebrando; comenzada o no): enviar correos solo se permite desde ella (`SESION_NO_PROXIMA` en una pendiente; `SESION_CELEBRADA` y `SESION_VENCIDA` en las que ya terminaron). Las demás sesiones solo conservan su historial de enviados. `para`, `cc` y `cco` son listas de correos (se normalizan y se quitan repetidos); debe haber al menos un correo en `para`; todos con formato válido; `asunto` obligatorio (máx. 300); `cuerpoDoc` es un `Documento` (acepta también `cuerpo` en texto plano, un párrafo por línea; si llegan ambos, gana el documento) con hasta 20 000 caracteres de texto plano. Las marcas y nodos son los de la lista blanca de `Documento`; el servidor real lo convertirá a HTML al enviar. La marca `oculto` no tiene efecto en un correo. `archivosPunto` son ids de archivos adjuntos a puntos (deben existir y el usuario debe poder verlos); `archivosExternos` son `File[]` (máx. 10, 25 MB en total). **El prototipo solo valida y simula el envío** (espera un momento y responde); el servidor real mandará el correo. Cada envío correcto queda guardado en el historial (`CorreoEnviado`).
- Los correos de los remitentes los usará el envío real de los engroses (`enviarEngrose`).

### Horarios de la celebración

Una sesión se celebra en tres pasos: **cerrar la lista**, **comenzar** y **celebrar** (finalizar). Reglas del servidor:

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `comenzarSesion(id)` | id de sesión | `Sesion` actualizada (`horaInicio` = ahora) | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `LISTA_ABIERTA` |
| `editarHorario(id, cambios)` | id, `{ horaInicio?: "HH:MM", horaFin?: "HH:MM" }` | `Sesion` actualizada | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `VALIDACION`, `HORARIO_INVALIDO` |

- `comenzarSesion` exige la lista cerrada y es idempotente (si ya comenzó, no cambia la hora). No aplica a una sesión celebrada.
- **Estado y operaciones.** Solo la sesión **próxima** se puede comenzar o celebrar (`SESION_NO_PROXIMA`; las pendientes todavía no y las demás ya no). Una sesión **no celebrada** (roja) es de solo lectura: toda operación que cambie sus puntos, su lista, su asistencia o sus horarios se rechaza con `SESION_VENCIDA` (se puede seguir leyendo, y eliminar si es extraordinaria). Una sesión celebrada ya se rechazaba con `SESION_CELEBRADA`.
- `celebrarSesion` exige que la sesión haya comenzado (`SESION_NO_COMENZADA`) y además de `celebrada` fija `horaFin` = ahora.
- `editarHorario` corrige la **hora del día** de una marca ya existente, **conservando su fecha**: no se puede editar `horaFin` sin que exista, ni `horaInicio` sin haber comenzado (`VALIDACION`); el formato es `HH:MM` (`VALIDACION`); y la hora de inicio no puede ser posterior a la de fin (`HORARIO_INVALIDO`). **Se permite siempre**, también con la sesión ya celebrada (o vencida): las horas se pueden corregir después, como en PlenoLOCAL (decisión del usuario; antes SIGEP las bloqueaba al celebrar). Como el texto de introducción y de cierre del acta se derivan de estas horas, el acta automática las refleja; un bloque del acta ya editado a mano conserva su texto.

### Acta editable

El acta de una sesión celebrada se arma con **bloques** derivados de la sesión (introducción, y por cada punto su contenido, votación, acuerdo y anexo, más el cierre). El administrador puede editar cualquier bloque a mano; lo editado se guarda aparte, por bloque, y es la versión que se descarga. Los bloques sin editar se siguen generando solos con los datos de la sesión.

- **Clave de bloque:** `intro`, `cierre` o `punto_<id del punto>_<contenido|votacion|acuerdo|anexo>`. El texto automático de cada bloque lo construye el cliente (`utils/actaSesion.js`); el servidor solo guarda la versión editada.

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `editarBloqueActa(sesionId, clave, doc)` | id de sesión, clave de bloque y un `Documento` | `Sesion` actualizada (con `actaBloques`) | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_NO_CELEBRADA`, `VALIDACION` |
| `restablecerBloqueActa(sesionId, clave)` | id de sesión y clave de bloque | `Sesion` actualizada | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_NO_CELEBRADA`, `VALIDACION` |

- Solo el `administrador` escribe y **solo con la sesión celebrada** (`SESION_NO_CELEBRADA`): antes de celebrar el acta aún no existe. La clave debe tener el formato de arriba y, si es de un punto, ese punto debe existir en la sesión (`NO_ENCONTRADO`); los puntos **confidenciales** no se editan (`VALIDACION`). El documento se valida con la lista blanca de `Documento`.
- `restablecerBloqueActa` borra la versión editada y es **idempotente** (si el bloque no estaba editado, no cambia nada).
- El Word del acta (`utils/actaSesion.js`, también el archivo automático `Acta - …`) usa la versión editada de cada bloque cuando existe. El **acta pública** queda fuera por ahora.

### Asistencia a la sesión

La asistencia es **por sesión** (en PlenoLOCAL era una marca global de cada integrante). El servidor guarda en la sesión solo las **ausencias** (`ausentes`: ids de integrantes marcados como no presentes; lista vacía por omisión): **todos los integrantes están presentes salvo que se marquen ausentes**, así que un integrante nuevo entra como presente, igual que en PlenoLOCAL.

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `listarAsistencia(sesionId)` | id de sesión | `Asistencia[]`: `{ integranteId, presente }` por cada integrante actual, en su orden | `NO_ENCONTRADO` |
| `registrarAsistencia(sesionId, integranteId, presente)` | sesión, integrante, bool | `Asistencia[]` actualizada | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `VALIDACION` |

- Una sesión **celebrada** no admite cambios de asistencia (`SESION_CELEBRADA`). `registrarAsistencia` es idempotente.
- **Se congela al celebrar:** `celebrarSesion` guarda en la sesión una copia de los asistentes (`asistentes`: `{ integranteId, nombre, tratamiento, presidente, presente }` por cada integrante del momento) y la sesión celebrada la entrega tal cual (`null` en las celebradas antes de este cambio y en las no celebradas). `listarAsistencia` de una celebrada lee de esa copia, así el acta no cambia si luego se edita o elimina un integrante.
- El conteo (presentes / total) no se entrega: lo calcula quien lo muestra.
- Al eliminar un integrante, se quita de `ausentes` de las sesiones no celebradas.

### Sesiones extraordinarias

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `listarFechasExtraordinaria()` | — | `string[]` (fechas `YYYY-MM-DD` disponibles, ascendentes) | — |
| `crearSesionExtraordinaria(fecha)` | fecha | `Sesion` creada (con derivados) | `NO_AUTORIZADO`, `VALIDACION`, `FECHA_NO_DISPONIBLE` |
| `eliminarSesion(id)` | id de sesión | `Sesion[]` (lista completa, con derivados) | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_ORDINARIA`, `SESION_CELEBRADA` |

- **Fechas disponibles** (con el reloj del servidor, `hoy`): desde `hoy` —o desde el día siguiente si `hoy` es una sesión ordinaria— hasta el día anterior a la **siguiente sesión ordinaria**, o hasta `hoy` + 60 días si no hay ninguna, sin pasar nunca del 31 de diciembre del año en curso. Se excluyen sábados y domingos, el día de sesión ordinaria del calendario de ese año (`diaSemana`, si el año tiene calendario), los días dentro de un periodo vacacional del calendario de ese año y toda fecha que ya tenga una sesión (una por fecha).
- `crearSesionExtraordinaria` rechaza con `FECHA_NO_DISPONIBLE` cualquier fecha que no esté en esa lista. Crea la sesión con `tipo: 'extraordinaria'`, sin celebrar y con la lista abierta.
- `eliminarSesion` solo aplica a **extraordinarias** (`SESION_ORDINARIA` si es ordinaria; las ordinarias se ajustan con vacaciones o asuetos) y no a las celebradas (`SESION_CELEBRADA`). Elimina también los puntos de la sesión y sus archivos, en una sola transacción.
- Las extraordinarias no pertenecen al calendario: `agregarAsueto` / `quitarAsueto` rechazan (`VALIDACION`) una sesión extraordinaria como origen o destino, y `generarCalendarioAnual` con `sobrescribir` las **archiva** junto con el resto de las sesiones del año (ver "Sobrescribir = archivar y empezar de cero").

### Ajuste del número de sesión

El consecutivo oficial se calcula desde el inicio del año; si el órgano ya había celebrado sesiones antes de usar el sistema, el administrador fija el número real con un **ancla**.

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `establecerNumeroSesion(sesionId, numero)` | id de sesión, entero ≥ 1 | `Sesion[]` (lista completa, con derivados) | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `VALIDACION`, `SESION_CELEBRADA`, `SESION_VENCIDA` |

- Guarda `numeroAncla` en la sesión. Desde esa sesión, la cuenta de su año y tipo continúa a partir de `numero` (las posteriores se renumeran solas); las anteriores no cambian.
- Se quitan los `numeroAncla` de las sesiones **posteriores** del mismo año y tipo (el nuevo ancla manda desde su fecha); los de sesiones anteriores se conservan.
- Solo aplica a sesiones no celebradas ni vencidas (`proxima` o `pendiente`). Una sesión celebrada conserva su número.
- Regenerar el calendario con "sobrescribir" archiva las sesiones con su ancla: la numeración del año nuevo vuelve a empezar en 1.

### Operaciones de calendario

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `obtenerCalendario(anio)` | año (int) | `Calendario` \| `null` | `VALIDACION` |
| `generarCalendarioAnual(anio, datos, sobrescribir)` | año, `{ diaSemana, vacaciones }`, bool | `{ calendario, sesiones, generacion }` (el calendario guardado, la lista completa de sesiones con derivados y la `Generacion` creada, o `null` si no se archivó nada) | `NO_AUTORIZADO`, `VALIDACION`, `CALENDARIO_EXISTE` |
| `resumenArchivoCalendario(anio)` | año | `{ sesiones, celebradas, extraordinarias, puntos, archivos }`: lo que archivaría sobrescribir ese año | `NO_AUTORIZADO`, `VALIDACION` |
| `listarGeneraciones(anio)` | año | `Generacion[]` del año, la más reciente primero | `VALIDACION` |
| `agregarAsueto(anio, asueto)` | año, `{ fecha, destino }` | `{ calendario, sesiones }` | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `VALIDACION`, `SESION_CELEBRADA` |
| `quitarAsueto(anio, fecha)` | año, fecha del asueto | `{ calendario, sesiones }` | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `VALIDACION`, `SESION_CELEBRADA` |
| `agregarVacaciones(anio, periodo)` | año, `{ inicio, fin }` | `{ calendario, sesiones }` | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `VALIDACION`, `SESION_CELEBRADA` |
| `quitarVacaciones(anio, inicio)` | año, inicio del periodo | `{ calendario, sesiones }` | `NO_AUTORIZADO`, `NO_ENCONTRADO` |

- `generarCalendarioAnual` guarda el calendario del año y crea las sesiones que falten (las existentes se conservan con su `celebrada`). Es **atómica** y **idempotente**.
- Si ya existe un calendario de ese año y `sobrescribir` no es `true` → `CALENDARIO_EXISTE`.
- **Sobrescribir = archivar y empezar de cero.** Con `sobrescribir: true`, **todo lo del año** (todas las sesiones —ordinarias y extraordinarias, celebradas o no—, sus puntos, los binarios de sus archivos y la asistencia y demás hechos guardados en la sesión) se **mueve, sin perderse**, a almacenes de archivo, en la **misma transacción atómica** que guarda el calendario nuevo y crea sus sesiones. Los almacenes activos quedan limpios (las listas, los consecutivos y las actas automáticas se recalculan solos y la numeración vuelve a empezar en 1), y la sesión nueva de una fecha que ya existía no choca con la archivada. Los **asuetos se reinician** (el calendario nuevo nace sin asuetos; se agregan después). El integrante, el SEPLE y los catálogos no son del año y no se tocan.
- **`Generacion`** (un registro por cada archivado): `{ id, anio, creadoEn, creadoPor, calendario (el anterior, o null), resumen: { sesiones, celebradas, extraordinarias, puntos, archivos } }`. Los datos archivados conservan sus ids y llevan el `generacionId`; ninguna operación activa los devuelve (se consultarán desde la papelería de reciclaje, pendiente, que también podrá restaurarlos). `resumenArchivoCalendario` permite mostrar al usuario lo que se archivará antes de confirmar.
- Validación (`VALIDACION`): `anio` entero entre 2000 y 2100; `diaSemana` entero de 1 a 5; cada vacación con fechas válidas e `inicio <= fin`.
- **Asuetos sin regenerar el calendario.** `agregarAsueto` exige que el año ya tenga calendario (`NO_ENCONTRADO` si no). Valida que `fecha` sea del año y caiga en `diaSemana`, que `destino` sea `fecha ± 1` y no caiga en vacaciones, y que no haya ya un asueto en esa `fecha`. La sesión de `fecha` debe existir, no estar celebrada (`SESION_CELEBRADA`) ni tener puntos (`VALIDACION`): se elimina y se crea la del `destino` (si no existía). `quitarAsueto` revierte: elimina la sesión del `destino` (que no debe estar celebrada ni tener puntos) y recrea la de `fecha` si no cae en vacaciones. Ambas son atómicas y suben la `version` del calendario.
- **Periodos vacacionales sin regenerar el calendario.** `agregarVacaciones` exige calendario del año (`NO_ENCONTRADO`). Valida fechas del año con `inicio <= fin`, que no se encime con otro periodo y que no cubra la `fecha` ni el `destino` de un asueto (`VALIDACION`). Las sesiones **ordinarias** dentro del periodo no deben estar celebradas (`SESION_CELEBRADA`) ni tener puntos (`VALIDACION`): se eliminan junto con el guardado del periodo; las extraordinarias no se tocan. `quitarVacaciones` quita el periodo y recrea las sesiones ordinarias del rango en `diaSemana` (las que no existan). Ambas son atómicas y suben la `version` del calendario; la numeración se recalcula al leer.
- `crearSesiones(fechas)` sigue en el contrato (crea sesiones **ordinarias** sueltas), pero el cliente no la usa; las extraordinarias se crean con `crearSesionExtraordinaria`.

### Papelera de puntos (reciclaje)

Un punto que sale de la lista de una sesión **no se pierde**: pasa a la **papelera**, un almacén **global**, que no pertenece a ninguna sesión. Por eso sobrevive a todo: la eliminación de una extraordinaria, el archivado de un año al regenerar el calendario con "sobrescribir" y la celebración. Ninguna operación de sesión o de calendario toca la papelera, y los archivos adjuntos del punto se conservan.

Una entrada de la papelera es un `Punto` sin `sesionId`, con estos campos más: `motivo` (`pendiente` · `eliminado` · `borrador`), `sesionOrigenId` (id de la sesión de la que salió, aunque ya no exista; `null` en un borrador), `movidoEn` y `movidoPor`. No lleva `numero`. Para el `lector`, los confidenciales salen ocultos como en `listarPuntos`, y los borradores no se le entregan.

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `retirarPunto(id)` | id de punto | Entrada de la papelera con `motivo: "pendiente"` | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `SESION_VENCIDA`, `SESION_COMENZADA`, `PUNTO_TRATADO`, `VALIDACION` |
| `eliminarPunto(id)` | id de punto | — | Los de siempre (`LISTA_CERRADA`, `SESION_CELEBRADA`…). **Ya no borra:** el punto pasa a la papelera con `motivo: "eliminado"`. |
| `celebrarSesion(id)` | id de sesión | Sesión celebrada | Los puntos **sin tratar** de la sesión pasan a la papelera con `motivo: "pendiente"`, en la misma transacción que la celebración. |
| `listarPapelera()` | — | Entradas de toda la papelera, la más reciente primero | — |
| `restaurarPunto(id, sesionId)` | id de la entrada y sesión destino | `Punto` ya en la lista de esa sesión (al final de su sección, tratado y sin votación) | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `SESION_VENCIDA`, `SESION_COMENZADA`, `LISTA_CERRADA`, `VALIDACION` |

- `retirarPunto` solo antes de **comenzar** la sesión (`SESION_COMENZADA` después); no aplica a puntos fijos (`VALIDACION`) ni a puntos ya tratados (`PUNTO_TRATADO`); es idempotente y borra el aviso de edición pendiente del punto. `eliminarPunto` también borra su aviso.
- `restaurarPunto`: la sesión destino debe estar abierta y no haber comenzado. Si es una sesión **distinta de la de origen** y tiene la lista cerrada, se rechaza con `LISTA_CERRADA` salvo en las secciones que `admiteConListaCerrada` (igual que crear un punto); si es la **misma sesión de origen** se permite (deshacer un retiro sin reabrir la lista).
- Retirar, eliminar, restaurar y celebrar **renumeran** la sesión: el cliente vuelve a pedir `listarPuntos` (y `listarPapelera`). Una entrada de la papelera no se puede editar, marcar, votar ni adjuntar (`NO_ENCONTRADO`: no es un punto de ninguna lista).
- Sus archivos adjuntos no se descargan desde la papelera hasta que el punto vuelve a una lista.
- Por definir: eliminar definitivamente (vaciar) entradas de la papelera.

#### Puntos en borrador

Un **borrador** es un punto que todavía no pertenece a ninguna sesión: se guarda con datos incompletos y vive en la papelera con `motivo: "borrador"` (sin `sesionOrigenId`). No se numera, no aparece en ninguna lista, documento, acta ni ZIP, y no bloquea cerrar la lista ni celebrar.

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `guardarPuntoBorrador(datos)` | Los campos de `crearPunto` (todos opcionales salvo `seccion`) y `archivos` | Entrada de la papelera con `motivo: "borrador"` | `NO_AUTORIZADO`, `VALIDACION`, `ARCHIVO_INVALIDO` |
| `editarPuntoBorrador(id, version, cambios)` | id, `version` y los campos a cambiar; `archivos` se **agregan** a los del borrador | Entrada actualizada (`version` + 1) | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `CONFLICTO`, `VALIDACION`, `ARCHIVO_INVALIDO` |
| `eliminarPuntoBorrador(id)` | id | — | `NO_AUTORIZADO`, `NO_ENCONTRADO` |
| `moverABorradores(id)` | id de un punto de una sesión | Entrada de la papelera con `motivo: "borrador"` | Los de `eliminarPunto` (`NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `SESION_VENCIDA`, `LISTA_CERRADA`, `VALIDACION` en fijos) |

- **Validación mínima:** `seccion` válida y que no sea de solo puntos fijos; `remitente`, contenido, acuerdo y archivos pueden faltar; lo que venga se valida igual que en un punto (remitente del catálogo, largo del texto, documento, nombre de carpeta, tipos y límites de archivos). Debe traer al menos un dato (contenido, acuerdo, nombre de carpeta o un archivo).
- **Registrar** un borrador es `restaurarPunto(id, sesionId)`: aplica la **validación completa** de `crearPunto` (`VALIDACION` con lo que falte, p. ej. "El acuerdo es obligatorio.") y la regla de la lista cerrada (un borrador no tiene sesión de origen), registra el evento `creado` en el historial y lo deja como un punto normal, tratado y al final de su sección.
- `moverABorradores` saca el punto de su sesión (renumera) y lo deja como borrador: sin `sesionOrigenId`, sin votación, conserva su texto y archivos, y borra su aviso de edición.
- `eliminarPuntoBorrador` borra el borrador y sus archivos de forma definitiva; solo aplica a borradores (`NO_ENCONTRADO` para otras entradas).

### Operaciones de archivos, de orden y de celebración

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `registrarVotacion(id, votacion)` | id de punto, `Votacion \| null` | `Punto` actualizado | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `VALIDACION` |
| `marcarPunto(id, tratado)` | id de punto + bool | `Punto` actualizado | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `VALIDACION` |
| `enviarEngrose(puntoId)` | id de punto | `Punto` actualizado (`engroseEnviado: true`, `engroseEnviadoEn` = ahora) | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_NO_CELEBRADA`, `VALIDACION` |
| `marcarPuntos(sesionId, tratado)` | id de sesión + bool | `Punto[]` de la sesión (ordenados, ya filtrados según el usuario) | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `VALIDACION` |
| `adjuntarArchivos(puntoId, archivos, opciones?)` | id de punto + archivos (binarios, o `{ archivo, ruta }` si vienen de una carpeta) + `{ informativo: true }` opcional | `Punto` actualizado (`version` + 1) | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `ARCHIVO_INVALIDO` |
| `eliminarArchivo(puntoId, archivoId)` | ids | `Punto` actualizado | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA` |
| `renombrarArchivo(puntoId, archivoId, nombre)` | id de punto, id de archivo y el **nombre nuevo completo** (sin el número, que se deriva) | `Punto` actualizado (`version` + 1; el archivo conserva su `id`, `orden` y contenido) | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `ARCHIVO_INVALIDO` (vacío, más de 200 caracteres, con `\ / : * ? " < > \|` o con otra extensión) |
| `reordenarArchivos(puntoId, ids)` | id de punto + **ids de los archivos sueltos** (sin carpeta ni automáticos) en el orden deseado | `Punto` actualizado | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `CONFLICTO`, `VALIDACION` |
| `descargarArchivo(archivoId)` | id | `{ nombre, tipo, blob }` (en el servidor real, una URL firmada) | `NO_AUTORIZADO` (punto confidencial para un `lector`), `NO_ENCONTRADO`. **Cualquier rol puede abrir un archivo para verlo**, salvo los de un punto que está en la papelera, que solo sirve al `administrador`; el `lector` no descarga porque la interfaz le oculta los botones de descarga (limitación: los bytes llegan al navegador; impedir de verdad la descarga exige que el servidor real sirva el archivo solo para vista) |
| `reordenarPuntos(sesionId, seccion, ids)` | sesión, sección e **ids de la sección en el orden deseado** | `Punto[]` de esa sección, ya ordenados | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `CONFLICTO`, `VALIDACION` |

- `reordenarArchivos` recibe el orden **completo** de los archivos sueltos del punto; es atómica e idempotente (repetir el mismo orden no cambia nada); si `ids` no es exactamente el conjunto actual → `CONFLICTO` (el cliente recarga). Se permite con la lista cerrada, igual que adjuntar. Los archivos de carpeta no se reordenan.
- `enviarEngrose(puntoId)` **simula** el envío del engrose (el servidor real mandará el correo al remitente): solo aplica a puntos con engrose (con hoja de acuerdo; no fijos ni confidenciales; si no, `VALIDACION`) de una sesión **celebrada** (`SESION_NO_CELEBRADA`), marca `engroseEnviado` y fija `engroseEnviadoEn`. Se puede repetir (reenviar: solo actualiza el timestamp y `version`). Es una excepción documentada a la inmutabilidad de la sesión celebrada, como `editarHorario`. Los correos de los remitentes aún no son parte del contrato.
- `marcarPunto(id, tratado)` fija `tratado` (bool) del punto y devuelve el `Punto` actualizado. Es **idempotente** (repetir el mismo valor no cambia nada ni sube `version`) y no exige `version`: solo guarda un valor, no hay edición concurrente que proteger. Errores: `NO_AUTORIZADO`, `NO_ENCONTRADO`, `SESION_CELEBRADA`, `VALIDACION` (si `tratado` no es booleano). Solo cuando cambia el valor se incrementa `version` y se actualiza `modificadoEn`.
- `marcarPuntos` fija `tratado` en **todos** los puntos de la sesión que el usuario puede ver, en una sola operación **atómica** (o se aplican todos o ninguno). Es idempotente: solo cambian de `version` y `modificadoEn` los puntos cuyo valor cambió.
- `editarPunto` **no** modifica `tratado`.
- `crearPunto` / `editarPunto` aceptan, además de los campos de siempre, `contenidoDoc`, `acuerdoDoc`, `plantilla`, `introDoc`, `puenteDoc`, `bloquesActa` y `considerandosFijos` (ver "Documento"; `crearPunto` sin `considerandosFijos` los toma del catálogo, `editarPunto` sin ellos conserva los del punto). Cambiar de sección reinicia la votación; cambiar de plantilla no borra los bloques que el cliente envía.
- `crearPunto` / `editarPunto` aceptan además `nombreCarpeta` (opcional): el nombre de la carpeta del punto en el explorador de archivos y el ZIP de la sesión (el número del punto se antepone solo). Se recorta; máx. 100 caracteres, sin `\ / : * ? " < > |` ni `.`/`..` (`ARCHIVO_INVALIDO`, las mismas reglas de `renombrarCarpeta`). Vacío = sin nombre propio (el cliente nombra la carpeta por omisión según la sección: «Proyecto de acuerdo», o «Informe» en las secciones sin acuerdo): al crear no se guarda y al editar se borra. Un `editarPunto` que no lo envía lo conserva.
- `crearPunto` / `editarPunto` aceptan además `origenAG` (booleano, opcional): el punto se registró desde la sección que `permiteCambiarSeccion` (Asuntos generales) con otra sección como destino. Solo se guarda si la sección del punto es distinta de esa; en otro caso se descarta, y un valor no booleano → `VALIDACION`. El punto sigue perteneciendo a su sección (`seccion`: numeración, orden del documento, acta, ZIP y acciones); `origenAG` solo le dice al cliente que muestre un enlace a él en Asuntos generales. Con la lista cerrada, `crearPunto`, `restaurarPunto` y `trasladarPunto` evalúan la regla de `admiteConListaCerrada` contra Asuntos generales y no contra la sección del punto. `editarPunto` sin el campo lo conserva. Los puntos creados antes del campo no lo tienen.
- `trasladarPunto(id, sesionDestinoId)` pasa un punto del administrador de su sesión a otra sesión **próxima**, en una sola operación **atómica**, y devuelve el `Punto` ya en la sesión destino (al final de su misma sección, con su remitente y archivos, tratado y sin votación; se limpia su aviso de edición). Errores: `NO_AUTORIZADO`, `NO_ENCONTRADO`, `VALIDACION` (punto fijo, destino igual al origen o sin indicar), `SESION_CELEBRADA`, `SESION_VENCIDA` (origen o destino), `SESION_COMENZADA` (origen o destino ya comenzados), `LISTA_CERRADA` (origen con la lista cerrada; destino con la lista cerrada salvo en las secciones que `admiteConListaCerrada`, igual que crear un punto). Como renumera ambas sesiones, el cliente vuelve a pedir la lista tras trasladar.
- `crearPunto` (salvo en una sección que `admiteConListaCerrada`), `editarPunto`, `eliminarPunto` y `reordenarPuntos` rechazan con `LISTA_CERRADA` si la sesión tiene la lista cerrada.
- `establecerListaCerrada` es **idempotente** (fijar el mismo valor no cambia nada).
- **Todo `Punto` que devuelve el API lleva su `numero`.** Como crear, eliminar, mover o cambiar de sección **renumera** a otros puntos, el cliente vuelve a pedir `listarPuntos` después de esas operaciones; `marcarPunto`, `adjuntarArchivos` y `eliminarArchivo` no renumeran y devuelven el punto ya con su `numero`.
- Las operaciones que modifican un punto (`editarPunto`, `eliminarPunto`, `adjuntarArchivos`, `eliminarArchivo`) rechazan un **punto fijo** con `VALIDACION`. `marcarPunto` y `marcarPuntos` sí lo marcan (salvo los `encabezado`).
- `crearPunto` acepta `archivos` (binarios) opcionales y los valida con las mismas reglas de `adjuntarArchivos`. El formato antiguo `[{ nombre }]` se rechaza con `ARCHIVO_INVALIDO`.
- Las operaciones que tocan el punto y sus binarios (crear con archivos, adjuntar, quitar, y mover el punto a la papelera) son **atómicas**: o se aplican todas o ninguna.
- `editarPunto` **no** modifica `archivos` ni `orden`: para eso están `adjuntarArchivos`, `eliminarArchivo` y `reordenarPuntos`.
- `reordenarPuntos` recibe el orden **completo** de los puntos del administrador de la sección (**sin** los fijos, que siempre van primero) y devuelve todos los puntos de esa sección, fijos incluidos y con su `numero` nuevo; recibe el orden **completo** de la sección (atómico e idempotente: repetir el mismo orden no cambia nada). Si `ids` no es exactamente el conjunto actual de puntos de esa sección → `CONFLICTO` y el cliente recarga. Sección inexistente o `ids` que no es una lista → `VALIDACION`.

Notas de comportamiento:
- `crearSesiones` es **idempotente**: las fechas que ya existen se ignoran (no resetea `celebrada`); devuelve siempre la lista completa porque los derivados de las demás sesiones pueden cambiar.
- `celebrarSesion` exige que la sesión haya comenzado (`SESION_NO_COMENZADA`) y fija `horaFin`; devuelve solo la sesión celebrada; como `proxima` y `numeroSesion` de las demás pueden cambiar, el cliente vuelve a llamar `listarSesiones`.
- `editarPunto` con `version` distinta de la actual → `CONFLICTO` (el cliente debe recargar). Solo se modifican los campos permitidos del punto; el resultado se valida completo.
- Una sesión **celebrada es inmutable**: no admite crear, editar ni eliminar puntos.

### Publicación en carpeta (solo modo prototipo)
Puente temporal mientras no hay servidor: el administrador publica una copia de solo lectura en una carpeta compartida (por ejemplo, de OneDrive) y los lectores la cargan en su navegador. Solo existe en `LocalAPI`; `ServerConnection` responde `NO_IMPLEMENTADO` y se retira junto con `LocalAPI` al conectar el servidor real.

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `exportarPublicacion()` | — | `{ version: 2, publicadoEn, publicadoPor, general, sesiones, archivos }` (`general`: calendarios, integrantes, SEPLE y catálogos; `sesiones`: un objeto por sesión con `id`, la sesión, sus puntos, su historial y los metadatos de sus archivos) | `NO_AUTORIZADO` (no administrador) |
| `cargarPublicacion(paquete)` | el objeto anterior, con el `blob` de cada archivo | `{ publicadoEn }` | `NO_AUTORIZADO` (no lector), `VALIDACION` (paquete inválido) |
| `restaurarPublicacion(paquete)` | igual que `cargarPublicacion` | `{ publicadoEn }` | `NO_AUTORIZADO` (no administrador), `VALIDACION` (paquete inválido) |
| `suscribirCambios(fn)` | función sin argumentos | función para cancelar | — |

- **Se publica un respaldo por sesión**: cada sesión (sin `actaBloques`) con todos sus puntos, su historial y sus archivos, cualquiera que sea el estado de su lista; además calendarios, integrantes, SEPLE y catálogos. Al leer, el lector sigue sujeto a las reglas de siempre: no ve los puntos de una lista abierta (`puedeVerLista`). Los puntos confidenciales van ocultos (contenido "CONFIDENCIAL", sin acuerdo, hoja, votación, archivos ni historial). No se publican la papelera, los avisos de edición, el correo ni lo archivado por el calendario.
- `cargarPublicacion` reemplaza todos los datos del navegador del lector por los del paquete, en una sola transacción.
- El índice lleva `firmas` por sesión para que el lector distinga los cambios relevantes (aviso), los de solo abrir o cerrar una lista (se aplican sin aviso) y los de listas abiertas (se ignoran).
- `restaurarPublicacion` hace lo mismo para el administrador (recuperar los datos en otro equipo o tras una pérdida). No recupera lo que el paquete no trae: contenido confidencial, papelera, borradores, avisos de edición, correo ni acta editada. El cliente solo la ofrece sin carpeta de publicación vinculada y nunca escribe en la carpeta al restaurar.
- `suscribirCambios` avisa tras cada escritura de datos, para publicar de nuevo.

## Códigos de error

| Código | Cuándo |
|---|---|
| `NO_AUTORIZADO` | El usuario no tiene permiso para la operación. |
| `NO_ENCONTRADO` | La sesión o el punto no existe. |
| `VALIDACION` | Datos inválidos (fecha, sección, remitente, campos obligatorios, longitudes). |
| `CONFLICTO` | `version` desactualizada. |
| `SESION_CELEBRADA` | La operación no aplica a una sesión ya celebrada. |
| `LISTA_CERRADA` | La sesión tiene la lista de puntos cerrada y la operación no está permitida con ella cerrada. |
| `LISTA_ABIERTA` | Se intentó celebrar una sesión con la lista de puntos abierta. |
| `ARCHIVO_INVALIDO` | Archivo con tipo no permitido, que excede el tamaño (100 MB) o que supera el máximo por punto (30). |
| `SESION_NO_PROXIMA` | Se intentó comenzar o celebrar una sesión, o enviar un correo, desde una sesión que no es la próxima (`proxima`, la azul). |
| `SESION_VENCIDA` | La sesión ya pasó sin celebrarse (`no-celebrada`, la roja): es de solo lectura, no admite cambios. |
| `SIN_CORREO_REMITENTE` | El remitente del punto no tiene correo vinculado (`enviarAvisoEdicion`). |
| `AVISOS_PENDIENTES` | La sesión tiene avisos de edición sin enviar ni descartar y no se puede cerrar su lista. |
| `SESION_NO_CELEBRADA` | La operación exige una sesión ya celebrada (`enviarEngrose`). |
| `SESION_NO_COMENZADA` | Se intentó celebrar una sesión que aún no ha comenzado. |
| `SESION_COMENZADA` | La operación solo aplica antes de comenzar la sesión (`retirarPunto`, `restaurarPunto`). |
| `PUNTO_TRATADO` | El punto ya se marcó como tratado y no se puede retirar. |
| `HORARIO_INVALIDO` | La hora de inicio quedaría posterior a la de fin. |
| `FECHA_NO_DISPONIBLE` | La fecha no está entre las disponibles para una sesión extraordinaria. |
| `SESION_ORDINARIA` | La operación solo aplica a sesiones extraordinarias. |
| `CALENDARIO_EXISTE` | Ya hay un calendario de ese año y no se pidió sobrescribirlo. |
| `DUPLICADO` | Ya existe un integrante, contacto, plantilla o lista con ese correo o nombre, o un usuario con ese expediente o correo. |
| `ULTIMO_ADMINISTRADOR` | El cambio dejaría a SIGEP sin ningún `administrador` activo. |
| `USUARIO_PROPIO` | Se intentó cambiar el rol propio o desactivarse a sí mismo. |
| `LIMITE_ALCANZADO` | Ya hay 5 integrantes. |
| `EN_USO` | El integrante figura en la votación de una sesión celebrada. |
| `NO_IMPLEMENTADO` | Solo `ServerConnection`, en las operaciones que el backend aún no implementa. |
| `ERROR_SERVIDOR` | Error inesperado del servidor (HTTP 500). |
| `SIN_CONEXION` | Solo `ServerConnection`: no se pudo contactar al servidor o su respuesta no es del contrato. Lo genera el cliente, nunca el servidor. |

## Transporte HTTP (backend real)

`ServerConnection` llama al backend en `VITE_API_URL` con JSON y `Authorization: Bearer <token>`. Cada error responde con su código HTTP y el cuerpo `{ codigo, mensaje }`: `VALIDACION` → 400, sin token o token inválido → 401 (`NO_AUTORIZADO`), `NO_AUTORIZADO` → 403, `NO_ENCONTRADO` → 404, `ERROR_SERVIDOR` → 500 y el resto de los códigos de regla → 409. Rutas implementadas:

| Operación | Ruta |
|---|---|
| `listarCatalogos()` | `GET /catalogos` |
| `listarSesiones()` | `GET /sesiones` |
| `obtenerCalendario(anio)` | `GET /calendarios/{anio}` (sin calendario responde `null`) |
| `generarCalendarioAnual(anio, datos, sobrescribir)` | `POST /calendarios/{anio}/generar` con `{ diaSemana, vacaciones, sobrescribir }` |
| `resumenArchivoCalendario(anio)` | `GET /calendarios/{anio}/resumen-archivo` |
| `listarGeneraciones(anio)` | `GET /calendarios/{anio}/generaciones` |
| `agregarAsueto(anio, asueto)` | `POST /calendarios/{anio}/asuetos` con `{ fecha, destino }` |
| `quitarAsueto(anio, fecha)` | `DELETE /calendarios/{anio}/asuetos/{fecha}` |
| `agregarVacaciones(anio, periodo)` | `POST /calendarios/{anio}/vacaciones` con `{ inicio, fin }` |
| `quitarVacaciones(anio, inicio)` | `DELETE /calendarios/{anio}/vacaciones/{inicio}` |
| `obtenerUsuario()` | `GET /info/usuario` → `{ id, nombre, correo, rol }` con `origen` |
| `listarUsuarios()` | `GET /usuarios` |
| `registrarUsuario(datos)` | `POST /usuarios` con `{ expediente, nombre, correo, rol }` |
| `editarUsuario(id, version, cambios)` | `PUT /usuarios/{id}` con `{ version, nombre?, correo?, rol?, activo? }` |
| `listarBitacoraAccesos()` | `GET /bitacora-accesos` |
| `listarIntegrantes()` | `GET /integrantes` |
| `crearIntegrante(datos)` | `POST /integrantes` |
| `editarIntegrante(id, version, cambios)` | `PUT /integrantes/{id}` con `{ version, ...cambios }` |
| `eliminarIntegrante(id)` | `DELETE /integrantes/{id}` (responde 204) |
| `obtenerSecretarioEjecutivo()` | `GET /secretario-ejecutivo` (sin secretario responde `null`) |
| `guardarSecretarioEjecutivo(datos)` | `PUT /secretario-ejecutivo` |
| `eliminarSecretarioEjecutivo()` | `DELETE /secretario-ejecutivo` (responde 204; idempotente) |
| (chequeo de salud, sin token) | `GET /salud` |

Las demás operaciones se agregan aquí a medida que el backend las implementa.

Estado parcial del backend:
- `agregarVacaciones` y `quitarVacaciones` tienen ruta en esta tabla, pero el backend aún no las expone (responde 404).
- `eliminarIntegrante` todavía no comprueba `EN_USO` ni limpia el quórum de las votaciones y las ausencias: se agrega cuando existan puntos, votaciones y asistencia en el servidor.
- **Catálogos:** mientras no haya administración de catálogos, la semilla (`Semillas/catalogos.json` del backend, exportada de `LocalAPI/semilla.js` con `scripts/exportar-catalogos.mjs`) es la fuente: cada vez que se aplican las migraciones, el servidor agrega, corrige y quita filas para que la tabla coincida con ella.

### Subida y descarga de archivos en el servidor real (obligatorio)

Decisión tomada para el backend real; **no es opcional**. `LocalAPI` no la necesita (todo vive en el navegador), pero `ServerConnection` y el backend la implementan así desde el primer día. Las firmas de `crearPunto`, `adjuntarArchivos` y `guardarPuntoBorrador` **no cambian** para `context/`: la subida por partes vive dentro de `ServerConnection`.

- **Subida por partes (chunked upload), siempre**, no solo para archivos grandes: pasa por el proxy corporativo y por los límites de tamaño de IIS y Kestrel (unos 30 MB por omisión) sin subirlos, permite reintentar solo el pedazo que falló, reanudar tras un corte y mostrar el avance real.
  1. `POST /subidas` con `{ nombre, tamano, tipo, ruta? }` → `{ subidaId, tamanoParte }`. El servidor valida desde aquí tipo y tamaño (`ARCHIVO_INVALIDO`) y el permiso (`NO_AUTORIZADO`).
  2. `PUT /subidas/{subidaId}/partes/{n}` con el binario de la parte (partes de 5 MB, numeradas desde 1; se pueden enviar varias en paralelo y repetir una parte es idempotente).
  3. `GET /subidas/{subidaId}` → partes recibidas, para reanudar.
  4. `POST /subidas/{subidaId}/completar` (opcional `sha256` del archivo) → el servidor une las partes, comprueba tamaño e integridad y deja el archivo en una zona temporal.
  5. La operación del punto (`crearPunto`, `adjuntarArchivos`, `guardarPuntoBorrador`, `editarPuntoBorrador`) recibe los `subidaId` completados en lugar de los binarios y, **en una sola transacción**, mueve los archivos a su lugar definitivo y registra sus metadatos. Así un lote se acepta o se rechaza completo, como hoy.
  6. `DELETE /subidas/{subidaId}` cancela; las subidas sin completar o sin usar se borran solas tras 24 horas.
- **Almacenamiento:** el archivo **completo** se guarda en la carpeta del servidor (u otro almacenamiento que defina infraestructura), con un nombre interno (el `id`, nunca el nombre del usuario, para evitar rutas maliciosas o choques); la base de datos guarda la referencia y los metadatos (`Archivo`). El servidor escribe las partes a disco a medida que llegan; nunca tiene el archivo completo en memoria.
- **Descarga:** `descargarArchivo` responde con streaming y admite **peticiones por rangos** (HTTP `Range`, `Accept-Ranges: bytes`), para reanudar descargas y abrir un PDF sin bajarlo completo.
- Los límites de siempre se mantienen (100 MB por archivo, 30 por punto, tipos permitidos); el cliente los valida por comodidad y el servidor los vuelve a validar al iniciar y al completar.

## Autenticación y roles

Diseño acordado el 2026-11-30 e implementado en el backend y en el cliente. Pendiente: probarlo con un token real de SISEG.

La **autenticación** (quién es la persona) y la **autorización** (qué puede hacer) están separadas:

| Acceso | Quién | Identidad que entrega |
|---|---|---|
| **SISEG** (sistema institucional de seguridad) | Todos los usuarios de SIGEP | `expediente` |
| **Microsoft Entra ID** (un solo tenant) | Solo `administrador-ti` | `oid` |

- **Alcance de SISEG:** solo autentica. Las cuentas y las contraseñas se administran en SISEG; SIGEP no crea cuentas ni guarda o registra contraseñas. Los roles viven en la base de SIGEP.
- **Rol:** el servidor lo resuelve en **cada** petición a partir de la identidad, así que una baja o un cambio surten efecto de inmediato. Los encabezados `cve-rol` y `cvearea` de SISEG no otorgan ningún permiso.
- **Token:** `Authorization: Bearer <token>`. El servidor elige el validador según el emisor (dato aún sin verificar, que solo sirve para elegir) y ese validador comprueba el token completo. En Entra: firma, emisor (tenant), audiencia (`aud`), scope `acceso` (`scp`; `api://<client id>/acceso`, tokens v2) y que el `oid` esté en la configuración. En SISEG: el validador institucional (consulta a su servicio) y el expediente; si el servicio de SISEG no responde, la petición falla con `ERROR_SERVIDOR` y no se concede acceso.
- **`administrador-ti`:** se define **solo en la configuración del servidor**, como entradas `{ clave, nombre, oid?, expediente? }`; ninguna operación del API puede otorgarlo, editarlo ni quitarlo. La misma entrada admite los dos accesos y su `id` es `ti:<clave>` con cualquiera de ellos. Debe haber al menos dos personas en producción, y todas con `expediente` antes del retiro de Microsoft.
- **Sin rol:** una identidad válida sin registro, o con el usuario inactivo, recibe `rol: null`; el cliente muestra "Acceso restringido" y toda operación distinta de `obtenerUsuario` responde `NO_AUTORIZADO`.
- **Sesión de SISEG en el cliente:** el token se guarda en `sessionStorage` (nunca en una cookie compartida del dominio); se renueva a los 90 minutos de uso y la sesión se cierra tras 30 minutos de inactividad. A los 28 minutos se avisa. Al cerrarse por inactividad se vacía la caché y se conservan los borradores; si después entra otra persona (u otro rol), el cliente borra ambos antes de mostrar nada. Estos valores provienen de la plantilla institucional y se confirman con TI.
- **Modos del cliente** (`VITE_AUTH_MODE`): `local` (prototipo: identidad simulada; `VITE_LOCAL_ROL` = `administrador` por omisión, `lector` o `administrador-ti`) e `institucional` (SISEG y Entra a la vez: `VITE_SISEG_URL`, `VITE_ENTRA_CLIENT_ID`, `VITE_ENTRA_TENANT_ID`, `VITE_ENTRA_API_SCOPE`). `institucional` sustituye a `entra`.
- **SISEG simulado del backend:** solo para desarrollo y pruebas; el API no arranca si está activo en cualquier otro ambiente.
- **Autoría:** `creadoPor`, `modificadoPor` y `movidoPor` guardan el `id` del usuario de SIGEP. Los registros anteriores conservan el identificador con el que se crearon.

### Usuario

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | Asignado por el servidor (`usr_<uuid>`). |
| `expediente` | int | Expediente de SISEG, positivo y único. No cambia después de registrarlo. No puede ser el de un `administrador-ti`. |
| `nombre` | string | Obligatorio, máx. 200. |
| `correo` | string \| null | Opcional; formato válido y único; se guarda en minúsculas. Al editar, `""` lo quita y `null` u omitirlo no lo cambia. |
| `rol` | string | `administrador` · `lector`. |
| `activo` | bool | Empieza en `true`. Los usuarios se desactivan; nunca se borran. |
| `version`, `creadoEn`, `creadoPor`, `modificadoEn`, `modificadoPor` | | Control de versiones y autoría, del servidor. |

### EventoAcceso (bitácora de accesos)

Se registra en la misma transacción que el cambio; no se edita ni se borra.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | Asignado por el servidor. |
| `accion` | string | `registrado` · `editado` · `rol-cambiado` · `desactivado` · `reactivado`. |
| `usuarioId`, `usuarioNombre`, `expediente` | | Usuario afectado, como era al registrar el evento. |
| `antes`, `despues` | objeto \| null | Solo los campos que cambiaron. |
| `autorId`, `autorNombre` | string | Quién hizo el cambio. |
| `fecha` | string | Timestamp. |

Si una edición cambia varias cosas (por ejemplo, el nombre y el rol), se registra un evento por cada acción.

### Operaciones de usuarios

| Operación | Entrada | Salida | Errores |
|---|---|---|---|
| `obtenerUsuario()` | — | `{ id, nombre, correo, rol, origen }` del token. `origen`: `siseg` · `entra` (`local` en `LocalAPI`). Sin registro activo: `rol: null` e `id` propio de la identidad. | — |
| `listarUsuarios()` | — | `Usuario[]` por nombre, incluidos los inactivos | `NO_AUTORIZADO` |
| `registrarUsuario(datos)` | `{ expediente, nombre, correo?, rol }` | `Usuario` | `NO_AUTORIZADO`, `VALIDACION`, `DUPLICADO` |
| `editarUsuario(id, version, cambios)` | `{ nombre?, correo?, rol?, activo? }` | `Usuario` | `NO_AUTORIZADO`, `NO_ENCONTRADO`, `VALIDACION`, `CONFLICTO`, `DUPLICADO`, `USUARIO_PROPIO`, `ULTIMO_ADMINISTRADOR` |
| `listarBitacoraAccesos()` | — | `EventoAcceso[]`, del más reciente al más antiguo | `NO_AUTORIZADO` |

- Las cuatro últimas son para `administrador-ti` y `administrador`. Ambos pueden nombrar administradores y lectores.
- Nadie cambia su propio rol ni se desactiva (`USUARIO_PROPIO`). La regla de `ULTIMO_ADMINISTRADOR` aplica también a `administrador-ti`: para sustituir al último, primero se registra al nuevo.
- La comprobación del último administrador y el cambio ocurren en una transacción serializable, para que dos cambios simultáneos no dejen el sistema sin administradores.
- Registrar un expediente que ya existe, aunque esté inactivo, responde `DUPLICADO`: se reactiva con `editarUsuario`.
- Editar sin cambios devuelve el usuario igual: no sube `version` ni registra eventos.
- **Arranque:** con la base sin usuarios, `administrador-ti` registra al primer `administrador`, que después registra a los demás.

**Fuera de alcance por ahora:** permisos finos dentro de `administrador` (vivirán en la base de SIGEP) y Microsoft Graph para el correo y los archivos reales (los usaría el API con su propia identidad, nunca el usuario).

## Permisos

| Rol | Sesiones y puntos | Archivos | Confidenciales | Usuarios y bitácora de accesos |
|---|---|---|---|---|
| `administrador-ti` | **Nada**: toda operación de negocio responde `NO_AUTORIZADO`, incluidos catálogos, sesiones, órgano y correo | Nada | Nada | Sí |
| `administrador` | Lectura y escritura (CRUD de puntos y de sesiones, lista, celebración, correo, panel de control) | Los ve y los descarga | Los ve | Sí |
| `lector` | **Solo lectura**: ninguna operación de escritura (`NO_AUTORIZADO`), tampoco envíos de correo ni avisos. **Solo ve los puntos de una sesión cuando su lista está cerrada** (ver "Lista cerrada") | **Los ve en el visor, sin descargarlos**: `descargarArchivo` le entrega el archivo (salvo el de un punto confidencial o de una lista abierta) y la interfaz no ofrece descargas | **Ocultos**: reciben el punto con su `numero` y `confidencial: true`, pero con `contenido: "CONFIDENCIAL"`, sin acuerdo y sin archivos. Así la numeración es la misma para todos y no se filtra el contenido. | No |

- **Límite honesto:** el contenido de los puntos que el `lector` sí lee puede copiarse o capturarse, y los documentos Word automáticos (punto, orden del día, acta) se construyen en el cliente con datos que ya recibió; la interfaz le oculta sus descargas, pero impedirlas de verdad exige que el servidor real los genere. Lo mismo para "ver pero no descargar" un adjunto: los bytes llegan al navegador en cualquier caso. Y que `administrador-ti` no vea el contenido vale para la aplicación: quien administre el servidor o la base de datos podría leerlo por fuera.
- Las restricciones finas de lectura por remitente/colaborador están por definir; la regla siempre se aplica en el servidor.

## Pendiente de definir

- Estado de publicación de la sesión (`en preparación` → `publicado` → `celebrada`): si los lectores ven los puntos al crearse o al publicarse.
- Administración de catálogos (hoy solo lectura; las filas se cargan por semilla).
- Archivos en el servidor real: URLs firmadas, antivirus y cuotas totales (los límites por archivo y por punto ya están definidos arriba).
- Validación con un token real de SISEG, claves `CveSistema` y `CveModulo` de SIGEP y CORS (ver `REQUERIMIENTOS_SISEG.md`).
- Auditoría (bitácora de cambios) de las operaciones de negocio; la de usuarios ya está definida.
