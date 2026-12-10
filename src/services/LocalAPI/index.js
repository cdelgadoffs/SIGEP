import { ApiError } from '../ApiError.js';
import {
  STORE_SESIONES, STORE_PUNTOS, STORE_PAPELERA, STORE_CATALOGOS, STORE_ARCHIVOS, STORE_CALENDARIOS, STORE_INTEGRANTES, STORE_SECRETARIO,
  STORE_CONTACTOS_CORREO, STORE_PLANTILLAS_CORREO, STORE_LISTAS_CORREO, STORE_CORREOS_REMITENTES, STORE_CORREOS_ENVIADOS, STORE_AVISOS_EDICION,
  STORE_GENERACIONES, STORE_ARCHIVO_SESIONES, STORE_ARCHIVO_PUNTOS, STORE_ARCHIVO_BINARIOS, STORE_HISTORIAL, STORE_ARCHIVO_HISTORIAL,
  obtenerTodos, obtener, guardar, escribirVarios, alCambiar, reemplazarTodo,
} from './db.js';
import {
  usuarioActual, exigirEscritura, exigirDescarga, puedeVerConfidencial, puedeVerLista,
  validarFechasISO, calcularEstados, validarCalendario, validarAsueto, validarVacacion, generarFechasAnuales, enVacaciones,
  validarPunto, validarBorrador, normalizarPunto, validarNuevoNombreArchivo, validarNombreCarpeta, seccionParaLista,
  esPuntoFijo, analizarPuntoFijo, exigirNoFijo, exigirListaAbierta, validarVotacion, decorarPunto, engroseDePunto, generarPuntosFijos, ordenarPuntosDocumento, ocultarConfidencial,
  entradasDeArchivos, validarArchivos, prepararArchivos,
  combinarCambios, validarHoraDelDia, conHoraDelDia, fechasDisponiblesExtraordinaria, tipoDeSesion, decorarIntegrante, validarIntegrante, exigirEspacioEnQuorum, validarSecretario,
  validarClaveBloqueActa, docDesdeTexto, validarDocumento, nuevoEventoPunto, eventoCreacionSintetico, numerarArchivos, exigirSeccionAbierta, validarContactoCorreo, validarPlantillaCorreo, validarListaCorreo, validarCorreoRemitente, validarEnvioCorreo, textoPlanoDeDoc, diferenciaTexto, archivosAutomaticosDe,
} from './reglas.js';

async function estadoDeSesion(sesionId) {
  return calcularEstados(await obtenerTodos(STORE_SESIONES)).find((s) => s.id === sesionId)?.estado;
}

async function exigirSesionAbierta(sesionId) {
  const sesion = await obtener(STORE_SESIONES, sesionId);
  if (!sesion) throw new ApiError('NO_ENCONTRADO', 'La sesión no existe.');
  if (sesion.celebrada) throw new ApiError('SESION_CELEBRADA', 'La sesión ya fue celebrada y no admite cambios.');
  if (await estadoDeSesion(sesionId) === 'no-celebrada') {
    throw new ApiError('SESION_VENCIDA', 'La sesión ya pasó sin celebrarse y no admite cambios.');
  }
  return sesion;
}

async function exigirSesionProxima(sesionId) {
  const sesion = await exigirSesionAbierta(sesionId);
  if (await estadoDeSesion(sesionId) !== 'proxima') {
    throw new ApiError('SESION_NO_PROXIMA', 'Solo se puede comenzar o celebrar la sesión próxima.');
  }
  return sesion;
}

function porOrden(a, b) {
  if (a.orden !== b.orden) return a.orden - b.orden;
  if (a.creadoEn !== b.creadoEn) return a.creadoEn < b.creadoEn ? -1 : 1;
  return a.id < b.id ? -1 : 1;
}

function siguienteOrden(todos, sesionId, seccion) {
  const ordenes = todos.filter((p) => p.sesionId === sesionId && p.seccion === seccion).map((p) => p.orden);
  return Math.max(0, ...ordenes) + 1;
}

export async function listarCatalogos() {
  const filas = await obtenerTodos(STORE_CATALOGOS);
  return Object.fromEntries(filas.map((f) => [f.nombre, f.items]));
}

async function catalogosConIntegrantes() {
  const catalogos = await listarCatalogos();
  return { ...catalogos, integrantes: await listarIntegrantes() };
}

export async function listarSesiones() {
  return calcularEstados(await obtenerTodos(STORE_SESIONES));
}

export async function crearSesiones(fechas) {
  exigirEscritura();
  validarFechasISO(fechas);
  const existentes = new Set((await obtenerTodos(STORE_SESIONES)).map((s) => s.id));
  const ahora = new Date().toISOString();
  for (const id of new Set(fechas)) {
    if (existentes.has(id)) continue;
    await guardar(STORE_SESIONES, {
      id, tipo: 'ordinaria', celebrada: false, celebradaEn: null, version: 1,
      creadaEn: ahora, creadaPor: usuarioActual().id,
    });
  }
  return listarSesiones();
}

export async function obtenerCalendario(anio) {
  if (!Number.isInteger(anio)) throw new ApiError('VALIDACION', 'El año del calendario es inválido.');
  return (await obtener(STORE_CALENDARIOS, anio)) ?? null;
}

async function eventosDe(idsPuntos) {
  return (await obtenerTodos(STORE_HISTORIAL)).filter((e) => idsPuntos.has(e.puntoId));
}

async function puntosPorSesion() {
  return new Set((await obtenerTodos(STORE_PUNTOS)).map((p) => p.sesionId));
}

function nuevaSesion(id, ahora) {
  return { id, tipo: 'ordinaria', celebrada: false, celebradaEn: null, version: 1, creadaEn: ahora, creadaPor: usuarioActual().id };
}

function registroCalendario(calendario, existente, ahora) {
  return {
    ...calendario,
    version: (existente?.version ?? 0) + 1,
    modificadoEn: ahora,
    modificadoPor: usuarioActual().id,
  };
}

async function reunirDelAnio(anio) {
  const sesiones = (await obtenerTodos(STORE_SESIONES)).filter((s) => s.id.startsWith(`${anio}-`));
  const idsSesiones = new Set(sesiones.map((s) => s.id));
  const puntos = (await obtenerTodos(STORE_PUNTOS)).filter((p) => idsSesiones.has(p.sesionId));
  const idsPuntos = new Set(puntos.map((p) => p.id));
  const binarios = (await obtenerTodos(STORE_ARCHIVOS)).filter((a) => idsPuntos.has(a.puntoId));
  return { sesiones, puntos, binarios, eventos: await eventosDe(idsPuntos) };
}

function resumenDe({ sesiones, puntos, binarios }) {
  return {
    sesiones: sesiones.length,
    celebradas: sesiones.filter((s) => s.celebrada).length,
    extraordinarias: sesiones.filter((s) => tipoDeSesion(s) === 'extraordinaria').length,
    puntos: puntos.length,
    archivos: binarios.length,
  };
}

export async function resumenArchivoCalendario(anio) {
  exigirEscritura();
  validarCalendario(anio, { diaSemana: 1, vacaciones: [] });
  return resumenDe(await reunirDelAnio(anio));
}

export async function listarGeneraciones(anio) {
  validarCalendario(anio, { diaSemana: 1, vacaciones: [] });
  return (await obtenerTodos(STORE_GENERACIONES))
    .filter((g) => g.anio === anio)
    .sort((a, b) => (a.creadoEn < b.creadoEn ? 1 : -1));
}

export async function generarCalendarioAnual(anio, datos, sobrescribir) {
  exigirEscritura();
  const base = validarCalendario(anio, datos);
  const existente = await obtener(STORE_CALENDARIOS, anio);
  if (existente && sobrescribir !== true) {
    throw new ApiError('CALENDARIO_EXISTE', `Ya existe un calendario para ${anio}. Marca «Sobrescribir» para regenerarlo.`);
  }
  const calendario = { ...base, asuetos: [] };
  const fechas = generarFechasAnuales(calendario);
  const ahora = new Date().toISOString();
  const archivar = sobrescribir === true ? await reunirDelAnio(anio) : { sesiones: [], puntos: [], binarios: [], eventos: [] };
  const idsArchivadas = new Set(archivar.sesiones.map((s) => s.id));
  const vigentes = (await obtenerTodos(STORE_SESIONES)).filter((s) => !idsArchivadas.has(s.id));
  const nuevas = fechas.filter((id) => !vigentes.some((s) => s.id === id)).map((id) => nuevaSesion(id, ahora));
  const registro = registroCalendario(calendario, existente, ahora);
  const generacion = existente || archivar.sesiones.length > 0
    ? { id: `gen_${crypto.randomUUID()}`, anio, creadoEn: ahora, creadoPor: usuarioActual().id, calendario: existente ?? null, resumen: resumenDe(archivar) }
    : null;
  const copia = (valor) => ({ ...valor, generacionId: generacion?.id, clave: `${generacion?.id}:${valor.id}` });
  await escribirVarios({
    poner: [
      ...nuevas.map((valor) => ({ store: STORE_SESIONES, valor })),
      { store: STORE_CALENDARIOS, valor: registro },
      ...(generacion ? [{ store: STORE_GENERACIONES, valor: generacion }] : []),
      ...archivar.sesiones.map((valor) => ({ store: STORE_ARCHIVO_SESIONES, valor: copia(valor) })),
      ...archivar.puntos.map((valor) => ({ store: STORE_ARCHIVO_PUNTOS, valor: copia(valor) })),
      ...archivar.binarios.map((valor) => ({ store: STORE_ARCHIVO_BINARIOS, valor: copia(valor) })),
      ...archivar.eventos.map((valor) => ({ store: STORE_ARCHIVO_HISTORIAL, valor: copia(valor) })),
    ],
    borrar: [
      ...archivar.sesiones.map((s) => ({ store: STORE_SESIONES, id: s.id })),
      ...archivar.puntos.map((p) => ({ store: STORE_PUNTOS, id: p.id })),
      ...archivar.binarios.map((a) => ({ store: STORE_ARCHIVOS, id: a.id })),
      ...archivar.puntos.map((p) => ({ store: STORE_AVISOS_EDICION, id: p.id })),
      ...archivar.eventos.map((e) => ({ store: STORE_HISTORIAL, id: e.id })),
    ],
  });
  return { calendario: registro, sesiones: await listarSesiones(), generacion };
}

async function exigirCalendario(anio) {
  const calendario = await obtener(STORE_CALENDARIOS, anio);
  if (!calendario) throw new ApiError('NO_ENCONTRADO', `Aún no hay calendario para ${anio}. Genera el calendario primero.`);
  return calendario;
}

async function exigirSesionLibre(id, conPuntos, mensajePuntos) {
  const sesion = await obtener(STORE_SESIONES, id);
  if (!sesion) return null;
  if (sesion.celebrada) throw new ApiError('SESION_CELEBRADA', `La sesión del ${id} ya fue celebrada y no se puede reprogramar.`);
  if (conPuntos.has(id)) throw new ApiError('VALIDACION', mensajePuntos);
  return sesion;
}

export async function agregarAsueto(anio, asueto) {
  exigirEscritura();
  const calendario = await exigirCalendario(anio);
  const nuevo = validarAsueto(anio, calendario, asueto);
  const origen = await obtener(STORE_SESIONES, nuevo.fecha);
  if (!origen) throw new ApiError('VALIDACION', `No hay una sesión programada el ${nuevo.fecha}.`);
  if (tipoDeSesion(origen) !== 'ordinaria') throw new ApiError('VALIDACION', 'Las sesiones extraordinarias no se reprograman con asuetos.');
  await exigirSesionLibre(nuevo.fecha, await puntosPorSesion(), `La sesión del ${nuevo.fecha} ya tiene puntos; no se puede reprogramar.`);
  const destinoExiste = await obtener(STORE_SESIONES, nuevo.destino);
  if (destinoExiste && tipoDeSesion(destinoExiste) !== 'ordinaria') {
    throw new ApiError('VALIDACION', `El ${nuevo.destino} ya tiene una sesión extraordinaria; elige otro día.`);
  }
  const ahora = new Date().toISOString();
  const registro = registroCalendario({ ...calendario, asuetos: [...calendario.asuetos, nuevo] }, calendario, ahora);
  await escribirVarios({
    poner: [
      { store: STORE_CALENDARIOS, valor: registro },
      ...(destinoExiste ? [] : [{ store: STORE_SESIONES, valor: nuevaSesion(nuevo.destino, ahora) }]),
    ],
    borrar: [{ store: STORE_SESIONES, id: nuevo.fecha }],
  });
  return { calendario: registro, sesiones: await listarSesiones() };
}

export async function agregarVacaciones(anio, periodo) {
  exigirEscritura();
  const calendario = await exigirCalendario(anio);
  const nuevo = validarVacacion(anio, calendario, periodo);
  const conPuntos = await puntosPorSesion();
  const afectadas = (await obtenerTodos(STORE_SESIONES))
    .filter((s) => tipoDeSesion(s) === 'ordinaria' && s.id >= nuevo.inicio && s.id <= nuevo.fin);
  for (const s of afectadas) {
    await exigirSesionLibre(s.id, conPuntos, `La sesión del ${s.id} ya tiene puntos; no puede caer en vacaciones.`);
  }
  const ahora = new Date().toISOString();
  const vacaciones = [...calendario.vacaciones, nuevo].sort((a, b) => (a.inicio < b.inicio ? -1 : 1));
  const registro = registroCalendario({ ...calendario, vacaciones }, calendario, ahora);
  await escribirVarios({
    poner: [{ store: STORE_CALENDARIOS, valor: registro }],
    borrar: afectadas.map((s) => ({ store: STORE_SESIONES, id: s.id })),
  });
  return { calendario: registro, sesiones: await listarSesiones() };
}
export async function quitarVacaciones(anio, inicio) {
  exigirEscritura();
  const calendario = await exigirCalendario(anio);
  const periodo = calendario.vacaciones.find((v) => v.inicio === inicio);
  if (!periodo) throw new ApiError('NO_ENCONTRADO', `No hay un periodo vacacional que empiece el ${inicio}.`);
  const restantes = calendario.vacaciones.filter((v) => v.inicio !== inicio);
  const existentes = new Set((await obtenerTodos(STORE_SESIONES)).map((s) => s.id));
  const fechas = generarFechasAnuales({ anio, diaSemana: calendario.diaSemana, vacaciones: restantes, asuetos: calendario.asuetos })
    .filter((f) => f >= periodo.inicio && f <= periodo.fin && !existentes.has(f));
  const ahora = new Date().toISOString();
  const registro = registroCalendario({ ...calendario, vacaciones: restantes }, calendario, ahora);
  await escribirVarios({
    poner: [
      { store: STORE_CALENDARIOS, valor: registro },
      ...fechas.map((f) => ({ store: STORE_SESIONES, valor: nuevaSesion(f, ahora) })),
    ],
  });
  return { calendario: registro, sesiones: await listarSesiones() };
}
export async function quitarAsueto(anio, fecha) {
  exigirEscritura();
  const calendario = await exigirCalendario(anio);
  const asueto = calendario.asuetos.find((a) => a.fecha === fecha);
  if (!asueto) throw new ApiError('NO_ENCONTRADO', `No hay un asueto registrado el ${fecha}.`);
  const destino = await exigirSesionLibre(
    asueto.destino,
    await puntosPorSesion(),
    `La sesión del ${asueto.destino} ya tiene puntos; no se puede devolver al ${fecha}.`,
  );
  if (destino && tipoDeSesion(destino) !== 'ordinaria') {
    throw new ApiError('VALIDACION', `La sesión del ${asueto.destino} es extraordinaria; no se puede devolver al ${fecha}.`);
  }
  const origenExiste = await obtener(STORE_SESIONES, fecha);
  const ahora = new Date().toISOString();
  const restantes = calendario.asuetos.filter((a) => a.fecha !== fecha);
  const registro = registroCalendario({ ...calendario, asuetos: restantes }, calendario, ahora);
  const recrear = !origenExiste && !enVacaciones(calendario.vacaciones, fecha);
  await escribirVarios({
    poner: [
      { store: STORE_CALENDARIOS, valor: registro },
      ...(recrear ? [{ store: STORE_SESIONES, valor: nuevaSesion(fecha, ahora) }] : []),
    ],
    borrar: destino ? [{ store: STORE_SESIONES, id: asueto.destino }] : [],
  });
  return { calendario: registro, sesiones: await listarSesiones() };
}

export async function listarFechasExtraordinaria() {
  return fechasDisponiblesExtraordinaria(await obtenerTodos(STORE_SESIONES), await obtenerTodos(STORE_CALENDARIOS));
}

export async function crearSesionExtraordinaria(fecha) {
  exigirEscritura();
  validarFechasISO([fecha]);
  if (!(await listarFechasExtraordinaria()).includes(fecha)) {
    throw new ApiError('FECHA_NO_DISPONIBLE', 'Esa fecha no está disponible para una sesión extraordinaria.');
  }
  await guardar(STORE_SESIONES, { ...nuevaSesion(fecha, new Date().toISOString()), tipo: 'extraordinaria' });
  return (await listarSesiones()).find((s) => s.id === fecha);
}

export async function eliminarSesion(id) {
  exigirEscritura();
  const sesion = await obtener(STORE_SESIONES, id);
  if (!sesion) throw new ApiError('NO_ENCONTRADO', 'La sesión no existe.');
  if (tipoDeSesion(sesion) !== 'extraordinaria') {
    throw new ApiError('SESION_ORDINARIA', 'Las sesiones ordinarias no se pueden eliminar, solo ajustar con vacaciones o asuetos.');
  }
  if (sesion.celebrada) throw new ApiError('SESION_CELEBRADA', 'La sesión ya fue celebrada y no se puede eliminar.');
  const puntos = (await obtenerTodos(STORE_PUNTOS)).filter((p) => p.sesionId === id);
  const idsPuntos = new Set(puntos.map((p) => p.id));
  const archivos = (await obtenerTodos(STORE_ARCHIVOS)).filter((a) => idsPuntos.has(a.puntoId));
  const eventos = await eventosDe(idsPuntos);
  await escribirVarios({
    borrar: [
      { store: STORE_SESIONES, id },
      ...eventos.map((e) => ({ store: STORE_HISTORIAL, id: e.id })),
      ...puntos.map((p) => ({ store: STORE_PUNTOS, id: p.id })),
      ...puntos.map((p) => ({ store: STORE_AVISOS_EDICION, id: p.id })),
      ...archivos.map((a) => ({ store: STORE_ARCHIVOS, id: a.id })),
    ],
  });
  return listarSesiones();
}

export async function establecerListaCerrada(id, cerrada) {
  exigirEscritura();
  if (typeof cerrada !== 'boolean') throw new ApiError('VALIDACION', 'El valor de "cerrada" debe ser verdadero o falso.');
  const sesion = await exigirSesionAbierta(id);
  if (cerrada && (await obtenerTodos(STORE_AVISOS_EDICION)).some((a) => a.sesionId === id)) {
    throw new ApiError('AVISOS_PENDIENTES', 'Hay avisos de edición pendientes. Envíalos o descártalos antes de cerrar la lista.');
  }
  if (!!sesion.listaCerrada !== cerrada) {
    await guardar(STORE_SESIONES, { ...sesion, listaCerrada: cerrada, version: sesion.version + 1 });
  }
  return (await listarSesiones()).find((s) => s.id === id);
}

export async function establecerNumeroSesion(id, numero) {
  exigirEscritura();
  if (!Number.isInteger(numero) || numero < 1 || numero > 9999) {
    throw new ApiError('VALIDACION', 'El número de sesión debe ser un entero entre 1 y 9999.');
  }
  const sesion = await exigirSesionAbierta(id);
  const clave = `${id.slice(0, 4)}_${tipoDeSesion(sesion)}`;
  const ahora = new Date().toISOString();
  const posteriores = (await obtenerTodos(STORE_SESIONES)).filter(
    (s) => s.id > id && s.numeroAncla != null && `${s.id.slice(0, 4)}_${tipoDeSesion(s)}` === clave,
  );
  await escribirVarios({
    poner: [
      { store: STORE_SESIONES, valor: { ...sesion, numeroAncla: numero, version: sesion.version + 1, modificadaEn: ahora } },
      ...posteriores.map((s) => ({ store: STORE_SESIONES, valor: { ...s, numeroAncla: null, version: s.version + 1, modificadaEn: ahora } })),
    ],
  });
  return listarSesiones();
}

export async function celebrarSesion(id) {
  exigirEscritura();
  const sesion = await exigirSesionProxima(id);
  if (!sesion.listaCerrada) throw new ApiError('LISTA_ABIERTA', 'Debes cerrar la lista de puntos antes de celebrar la sesión.');
  if (!sesion.horaInicio) throw new ApiError('SESION_NO_COMENZADA', 'Debes comenzar la sesión antes de celebrarla.');
  const ahora = new Date().toISOString();
  const ausentes = sesion.ausentes ?? [];
  const secretario = await obtenerSecretarioEjecutivo();
  const asistentes = (await listarIntegrantes()).map((i) => ({
    integranteId: i.id, nombre: i.nombre, tratamiento: i.tratamiento, presidente: !!i.presidente, presente: !ausentes.includes(i.id),
  }));
  const sinTratar = (await obtenerTodos(STORE_PUNTOS)).filter((p) => p.sesionId === id && !p.tratado);
  await escribirVarios({
    poner: [
      {
        store: STORE_SESIONES,
        valor: {
          ...sesion, celebrada: true, celebradaEn: ahora, horaFin: ahora, asistentes, secretarioEjecutivo: secretario ? { nombre: secretario.nombre } : null, version: sesion.version + 1,
        },
      },
      ...sinTratar.map((p) => ({ store: STORE_PAPELERA, valor: aPapelera(p, 'pendiente', ahora) })),
    ],
    borrar: sinTratar.flatMap((p) => [{ store: STORE_PUNTOS, id: p.id }, { store: STORE_AVISOS_EDICION, id: p.id }]),
  });
  const lista = await listarSesiones();
  return lista.find((s) => s.id === id);
}

export async function comenzarSesion(id) {
  exigirEscritura();
  const sesion = await exigirSesionProxima(id);
  if (!sesion.listaCerrada) throw new ApiError('LISTA_ABIERTA', 'Debes cerrar la lista de puntos antes de comenzar la sesión.');
  if (!sesion.horaInicio) {
    await guardar(STORE_SESIONES, { ...sesion, horaInicio: new Date().toISOString(), version: sesion.version + 1 });
  }
  return (await listarSesiones()).find((s) => s.id === id);
}

export async function editarHorario(id, cambios) {
  exigirEscritura();
  const sesion = await obtener(STORE_SESIONES, id);
  if (!sesion) throw new ApiError('NO_ENCONTRADO', 'La sesión no existe.');
  const claves = ['horaInicio', 'horaFin'].filter((k) => cambios && k in cambios);
  if (claves.length === 0) throw new ApiError('VALIDACION', 'Indica la hora de inicio o la de fin.');
  const nuevo = { ...sesion };
  claves.forEach((clave) => {
    validarHoraDelDia(cambios[clave]);
    if (!sesion[clave]) {
      throw new ApiError('VALIDACION', clave === 'horaInicio' ? 'La sesión aún no ha comenzado.' : 'La sesión aún no ha terminado.');
    }
    nuevo[clave] = conHoraDelDia(sesion[clave], cambios[clave]);
  });
  if (nuevo.horaInicio && nuevo.horaFin && nuevo.horaInicio > nuevo.horaFin) {
    throw new ApiError('HORARIO_INVALIDO', claves.includes('horaInicio')
      ? 'La hora de inicio no puede ser posterior a la hora de fin.'
      : 'La hora de fin no puede ser anterior a la hora de inicio.');
  }
  await guardar(STORE_SESIONES, { ...nuevo, version: sesion.version + 1 });
  return (await listarSesiones()).find((s) => s.id === id);
}

async function sesionConActaEditable(sesionId, clave) {
  exigirEscritura();
  const sesion = await obtener(STORE_SESIONES, sesionId);
  if (!sesion) throw new ApiError('NO_ENCONTRADO', 'La sesión no existe.');
  if (!sesion.celebrada) throw new ApiError('SESION_NO_CELEBRADA', 'El acta solo se edita cuando la sesión ya fue celebrada.');
  const { puntoId } = validarClaveBloqueActa(clave);
  if (puntoId) {
    const punto = (await armarPuntos(sesionId)).find((p) => p.id === puntoId);
    if (!punto) throw new ApiError('NO_ENCONTRADO', 'El punto del bloque no existe en la sesión.');
    if (punto.confidencial) throw new ApiError('VALIDACION', 'Los puntos confidenciales no se editan en el acta.');
  }
  return sesion;
}

export async function editarBloqueActa(sesionId, clave, doc) {
  const sesion = await sesionConActaEditable(sesionId, clave);
  const documento = validarDocumento(doc);
  await guardar(STORE_SESIONES, { ...sesion, actaBloques: { ...(sesion.actaBloques ?? {}), [clave]: documento }, version: sesion.version + 1 });
  return (await listarSesiones()).find((s) => s.id === sesionId);
}

export async function restablecerBloqueActa(sesionId, clave) {
  const sesion = await sesionConActaEditable(sesionId, clave);
  if (sesion.actaBloques && clave in sesion.actaBloques) {
    const resto = { ...sesion.actaBloques };
    delete resto[clave];
    await guardar(STORE_SESIONES, { ...sesion, actaBloques: resto, version: sesion.version + 1 });
  }
  return (await listarSesiones()).find((s) => s.id === sesionId);
}

async function armarPuntos(sesionId) {
  const sesiones = await obtenerTodos(STORE_SESIONES);
  const sesion = sesiones.find((s) => s.id === sesionId);
  if (!sesion) return [];
  const catalogos = await catalogosConIntegrantes();
  const almacenados = (await obtenerTodos(STORE_PUNTOS)).filter((p) => p.sesionId === sesionId);
  const fijos = generarPuntosFijos(sesion, sesiones, catalogos.puntosFijos);
  const secretario = sesion.secretarioEjecutivo ?? await obtenerSecretarioEjecutivo();
  const presidente = sesion.asistentes
    ? sesion.asistentes.find((a) => a.presidente)
    : (catalogos.integrantes || []).find((i) => i.presidente);
  const contexto = { sesion, tipo: tipoDeSesion(sesion), presidente, secretario };
  const infoSesiones = new Map(calcularEstados(sesiones).map((s) => [s.id, s]));
  const nombreTipo = (tipo) => (catalogos.tiposSesion || []).find((t) => t.id === tipo)?.nombre ?? 'Ordinaria';
  return ordenarPuntosDocumento([...fijos, ...almacenados], catalogos.secciones || []).map((punto) => {
    const decorado = decorarPunto(punto, catalogos);
    const seccionPunto = (catalogos.secciones || []).find((s) => s.id === punto.seccion);
    const conHoja = !!seccionPunto?.requiereAcuerdo;
    const primero = seccionPunto?.primerNumeroArchivo ?? 1;
    const automaticos = archivosAutomaticosDe(decorado, { conHoja, primero, sesion, sesiones, infoSesiones, nombreTipo });
    return {
      ...decorado,
      archivos: numerarArchivos([...automaticos, ...(decorado.archivos || [])], primero),
      engrose: conHoja ? engroseDePunto(decorado, contexto, catalogos) : null,
    };
  });
}

async function puntoArmado(sesionId, id) {
  return (await armarPuntos(sesionId)).find((p) => p.id === id);
}

export async function listarPuntos(sesionId) {
  if (!puedeVerLista(await obtener(STORE_SESIONES, sesionId))) return [];
  const lista = await armarPuntos(sesionId);
  return puedeVerConfidencial() ? lista : lista.map(ocultarConfidencial);
}

async function armarPapelera() {
  const catalogos = await catalogosConIntegrantes();
  const lista = (await obtenerTodos(STORE_PAPELERA))
    .filter((p) => p.motivo !== 'borrador' || puedeVerConfidencial())
    .sort((a, b) => (a.movidoEn < b.movidoEn ? 1 : -1))
    .map((p) => decorarPunto(p, catalogos));
  return puedeVerConfidencial() ? lista : lista.map(ocultarConfidencial);
}

export async function listarPapelera() {
  return armarPapelera();
}

function aPapelera(punto, motivo, ahora) {
  const entrada = { ...punto, motivo, sesionOrigenId: punto.sesionId, movidoEn: ahora, movidoPor: usuarioActual().id, version: punto.version + 1, modificadoEn: ahora };
  delete entrada.sesionId;
  return entrada;
}

export async function retirarPunto(id) {
  exigirEscritura();
  exigirNoFijo(id);
  const actual = await obtener(STORE_PUNTOS, id);
  if (!actual) {
    if (await obtener(STORE_PAPELERA, id)) return (await armarPapelera()).find((p) => p.id === id);
    throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  }
  const sesion = await exigirSesionAbierta(actual.sesionId);
  if (sesion.horaInicio) throw new ApiError('SESION_COMENZADA', 'La sesión ya comenzó y no admite retirar puntos.');
  if (actual.tratado) throw new ApiError('PUNTO_TRATADO', 'El punto ya se marcó como tratado y no se puede retirar.');
  await escribirVarios({
    poner: [{ store: STORE_PAPELERA, valor: aPapelera(actual, 'pendiente', new Date().toISOString()) }],
    borrar: [{ store: STORE_PUNTOS, id }, { store: STORE_AVISOS_EDICION, id }],
  });
  return (await armarPapelera()).find((p) => p.id === id);
}

export async function restaurarPunto(id, sesionId) {
  exigirEscritura();
  const entrada = await obtener(STORE_PAPELERA, id);
  if (!entrada) throw new ApiError('NO_ENCONTRADO', 'El punto no está en la papelera.');
  if (!sesionId) throw new ApiError('VALIDACION', 'Debes indicar la sesión a la que se reintegra el punto.');
  const sesion = await exigirSesionAbierta(sesionId);
  if (sesion.horaInicio) throw new ApiError('SESION_COMENZADA', 'La sesión ya comenzó y no admite reintegrar puntos.');
  const esBorrador = entrada.motivo === 'borrador';
  if (esBorrador || sesionId !== entrada.sesionOrigenId) {
    const catalogos = await listarCatalogos();
    if (esBorrador) {
      try {
        if (!entrada.remitente) throw new ApiError('VALIDACION', 'Falta el remitente.');
        validarPunto(entrada, catalogos);
      } catch (e) {
        throw new ApiError(e.codigo, `El borrador está incompleto: ${e.mensaje}`);
      }
      exigirSeccionAbierta(entrada.seccion, catalogos);
    }
    exigirListaAbierta(sesion, seccionParaLista(entrada, catalogos), catalogos);
  }
  const punto = {
    ...entrada,
    sesionId,
    orden: siguienteOrden(await obtenerTodos(STORE_PUNTOS), sesionId, entrada.seccion),
    tratado: true,
    votacion: null,
    version: entrada.version + 1,
    modificadoEn: new Date().toISOString(),
  };
  ['motivo', 'sesionOrigenId', 'movidoEn', 'movidoPor'].forEach((campo) => delete punto[campo]);
  await escribirVarios({
    poner: [
      { store: STORE_PUNTOS, valor: punto },
      ...(esBorrador ? [{ store: STORE_HISTORIAL, valor: nuevoEventoPunto(id, 'creado', null, punto.modificadoEn) }] : []),
    ],
    borrar: [{ store: STORE_PAPELERA, id }],
  });
  const armado = await puntoArmado(sesionId, id);
  return puedeVerConfidencial() ? armado : ocultarConfidencial(armado);
}

function camposDeBorrador(datos, catalogos, esNuevo) {
  const normalizado = normalizarPunto({ ...datos, confidencial: datos.confidencial === true }, catalogos, esNuevo);
  return { ...normalizado, remitente: datos.remitente || null };
}

async function borradorExistente(id) {
  const entrada = await obtener(STORE_PAPELERA, id);
  if (!entrada || entrada.motivo !== 'borrador') throw new ApiError('NO_ENCONTRADO', 'El borrador no existe.');
  return entrada;
}

async function borradorArmado(id) {
  return (await armarPapelera()).find((p) => p.id === id);
}

export async function guardarPuntoBorrador(datos) {
  exigirEscritura();
  if (!datos || typeof datos !== 'object') throw new ApiError('VALIDACION', 'Datos del borrador inválidos.');
  const catalogos = await listarCatalogos();
  const archivos = entradasDeArchivos(Array.from(datos.archivos || []));
  validarBorrador(datos, catalogos, archivos.length);
  validarArchivos(archivos);
  const id = crypto.randomUUID();
  const { registros, metadatos } = prepararArchivos(id, archivos);
  const ahora = new Date().toISOString();
  const entrada = {
    id,
    ...camposDeBorrador(datos, catalogos, true),
    archivos: metadatos,
    tratado: true,
    votacion: null,
    motivo: 'borrador',
    sesionOrigenId: null,
    movidoEn: ahora,
    movidoPor: usuarioActual().id,
    version: 1,
    creadoPor: usuarioActual().id,
    creadoEn: ahora,
    modificadoEn: ahora,
  };
  await escribirVarios({
    poner: [
      { store: STORE_PAPELERA, valor: entrada },
      ...registros.map((valor) => ({ store: STORE_ARCHIVOS, valor })),
    ],
  });
  return borradorArmado(id);
}

export async function editarPuntoBorrador(id, version, cambios) {
  exigirEscritura();
  const actual = await borradorExistente(id);
  if (actual.version !== version) {
    throw new ApiError('CONFLICTO', 'El borrador cambió desde que lo cargaste. Recarga e intenta de nuevo.');
  }
  const catalogos = await listarCatalogos();
  const combinado = combinarCambios(actual, cambios || {});
  const nuevos = entradasDeArchivos(Array.from(cambios?.archivos || []));
  validarBorrador(combinado, catalogos, actual.archivos.length + nuevos.length);
  validarArchivos(nuevos, actual.archivos.length);
  const ordenBase = Math.max(0, ...actual.archivos.map((a, i) => a.orden ?? i + 1));
  const { registros, metadatos } = prepararArchivos(id, nuevos, ordenBase);
  const almacenado = { ...actual };
  ['contenido', 'acuerdo', 'nombreCarpeta', 'origenAG'].forEach((campo) => delete almacenado[campo]);
  const ahora = new Date().toISOString();
  const entrada = {
    ...almacenado,
    ...camposDeBorrador(combinado, catalogos),
    archivos: [...actual.archivos, ...metadatos],
    movidoEn: ahora,
    version: actual.version + 1,
    modificadoEn: ahora,
  };
  await escribirVarios({
    poner: [
      { store: STORE_PAPELERA, valor: entrada },
      ...registros.map((valor) => ({ store: STORE_ARCHIVOS, valor })),
    ],
  });
  return borradorArmado(id);
}

export async function eliminarPuntoBorrador(id) {
  exigirEscritura();
  const actual = await borradorExistente(id);
  await escribirVarios({
    borrar: [
      { store: STORE_PAPELERA, id },
      ...actual.archivos.map((a) => ({ store: STORE_ARCHIVOS, id: a.id })),
    ],
  });
}

export async function crearPunto(sesionId, datos) {
  exigirEscritura();
  if (!sesionId) throw new ApiError('VALIDACION', 'Debes indicar la sesión del punto.');
  const sesion = await exigirSesionAbierta(sesionId);
  const catalogos = await listarCatalogos();
  validarPunto(datos, catalogos);
  exigirSeccionAbierta(datos.seccion, catalogos);
  exigirListaAbierta(sesion, seccionParaLista(datos, catalogos), catalogos);
  const archivos = entradasDeArchivos(Array.from(datos.archivos || []));
  validarArchivos(archivos);
  const id = crypto.randomUUID();
  const { registros, metadatos } = prepararArchivos(id, archivos);
  const orden = siguienteOrden(await obtenerTodos(STORE_PUNTOS), sesionId, datos.seccion);
  const ahora = new Date().toISOString();
  const punto = {
    id,
    sesionId,
    ...normalizarPunto(datos, catalogos, true),
    archivos: metadatos,
    orden,
    tratado: true,
    votacion: null,
    version: 1,
    creadoPor: usuarioActual().id,
    creadoEn: ahora,
    modificadoEn: ahora,
  };
  await escribirVarios({
    poner: [
      { store: STORE_PUNTOS, valor: punto },
      { store: STORE_HISTORIAL, valor: nuevoEventoPunto(id, 'creado', null, ahora) },
      ...registros.map((valor) => ({ store: STORE_ARCHIVOS, valor })),
    ],
  });
  return puntoArmado(sesionId, id);
}

export async function editarPunto(id, version, cambios) {
  exigirEscritura();
  exigirNoFijo(id);
  const actual = await obtener(STORE_PUNTOS, id);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  const sesion = await exigirSesionAbierta(actual.sesionId);
  exigirListaAbierta(sesion);
  if (actual.version !== version) {
    throw new ApiError('CONFLICTO', 'El punto cambió desde que lo cargaste. Recarga e intenta de nuevo.');
  }
  const combinado = combinarCambios(actual, cambios);
  const catalogos = await listarCatalogos();
  validarPunto(combinado, catalogos);
  const cambiaSeccion = combinado.seccion !== actual.seccion;
  if (cambiaSeccion) exigirSeccionAbierta(combinado.seccion, catalogos);
  const almacenado = { ...actual };
  delete almacenado.contenido;
  delete almacenado.acuerdo;
  delete almacenado.nombreCarpeta;
  delete almacenado.origenAG;
  const punto = {
    ...almacenado,
    ...normalizarPunto(combinado, catalogos),
    orden: cambiaSeccion ? siguienteOrden(await obtenerTodos(STORE_PUNTOS), actual.sesionId, combinado.seccion) : actual.orden,
    ...(cambiaSeccion ? { votacion: null } : {}),
    version: actual.version + 1,
    modificadoEn: new Date().toISOString(),
  };
  const textoDe = (p) => `${textoPlanoDeDoc(p.contenidoDoc)} ${textoPlanoDeDoc(p.acuerdoDoc)}`;
  const aviso = {
    id,
    sesionId: punto.sesionId,
    puntoId: id,
    remitenteId: punto.remitente,
    diff: diferenciaTexto(textoDe(actual), textoDe(punto)),
    version: 1,
    creadoEn: punto.modificadoEn,
    creadoPor: usuarioActual().id,
  };
  await escribirVarios({
    poner: [
      { store: STORE_PUNTOS, valor: punto },
      { store: STORE_AVISOS_EDICION, valor: aviso },
      { store: STORE_HISTORIAL, valor: nuevoEventoPunto(id, 'editado', aviso.diff, punto.modificadoEn) },
    ],
  });
  return puntoArmado(punto.sesionId, id);
}

export async function trasladarPunto(id, sesionDestinoId) {
  exigirEscritura();
  exigirNoFijo(id);
  if (!sesionDestinoId) throw new ApiError('VALIDACION', 'Debes indicar la sesión de destino.');
  const actual = await obtener(STORE_PUNTOS, id);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  if (actual.sesionId === sesionDestinoId) throw new ApiError('VALIDACION', 'El punto ya está en esa sesión.');
  const origen = await exigirSesionAbierta(actual.sesionId);
  if (origen.horaInicio) throw new ApiError('SESION_COMENZADA', 'La sesión de origen ya comenzó y no admite trasladar puntos.');
  exigirListaAbierta(origen);
  const destino = await exigirSesionAbierta(sesionDestinoId);
  if (destino.horaInicio) throw new ApiError('SESION_COMENZADA', 'La sesión de destino ya comenzó y no admite recibir puntos.');
  const catalogos = await listarCatalogos();
  exigirListaAbierta(destino, seccionParaLista(actual, catalogos), catalogos);
  const ahora = new Date().toISOString();
  const punto = {
    ...actual,
    sesionId: sesionDestinoId,
    orden: siguienteOrden(await obtenerTodos(STORE_PUNTOS), sesionDestinoId, actual.seccion),
    tratado: true,
    votacion: null,
    version: actual.version + 1,
    modificadoEn: ahora,
  };
  await escribirVarios({
    poner: [
      { store: STORE_PUNTOS, valor: punto },
      { store: STORE_HISTORIAL, valor: nuevoEventoPunto(id, 'trasladado', { origenId: actual.sesionId, destinoId: sesionDestinoId }, ahora) },
    ],
    borrar: [{ store: STORE_AVISOS_EDICION, id }],
  });
  return puntoArmado(sesionDestinoId, id);
}

async function marcarFijo(id, tratado) {
  const { sesionId, clave } = analizarPuntoFijo(id);
  await exigirSesionAbierta(sesionId);
  const punto = await puntoArmado(sesionId, id);
  if (!punto) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  if (punto.encabezado) throw new ApiError('VALIDACION', 'Este punto no se marca como tratado.');
  if (!!punto.tratado !== tratado) {
    const sesion = await obtener(STORE_SESIONES, sesionId);
    await guardar(STORE_SESIONES, { ...sesion, fijosTratados: { ...(sesion.fijosTratados ?? {}), [clave]: tratado } });
  }
  return puntoArmado(sesionId, id);
}

export async function marcarPunto(id, tratado) {
  exigirEscritura();
  if (typeof tratado !== 'boolean') throw new ApiError('VALIDACION', 'El valor de "tratado" debe ser verdadero o falso.');
  if (esPuntoFijo(id)) return marcarFijo(id, tratado);
  const actual = await obtener(STORE_PUNTOS, id);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  await exigirSesionAbierta(actual.sesionId);
  if (!!actual.tratado !== tratado) {
    await guardar(STORE_PUNTOS, { ...actual, tratado, version: actual.version + 1, modificadoEn: new Date().toISOString() });
  }
  return puntoArmado(actual.sesionId, id);
}

export async function enviarEngrose(id) {
  exigirEscritura();
  exigirNoFijo(id);
  const actual = await obtener(STORE_PUNTOS, id);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  const sesion = await obtener(STORE_SESIONES, actual.sesionId);
  if (!sesion?.celebrada) throw new ApiError('SESION_NO_CELEBRADA', 'El engrose solo se envía cuando la sesión ya fue celebrada.');
  const armado = await puntoArmado(actual.sesionId, id);
  if (!armado?.engrose) throw new ApiError('VALIDACION', 'Este punto no tiene engrose.');
  await new Promise((resolver) => setTimeout(resolver, 300));
  const ahora = new Date().toISOString();
  await guardar(STORE_PUNTOS, { ...actual, engroseEnviado: true, engroseEnviadoEn: ahora, version: actual.version + 1, modificadoEn: ahora });
  return puntoArmado(actual.sesionId, id);
}

export async function registrarVotacion(id, votacion) {
  exigirEscritura();
  exigirNoFijo(id);
  const actual = await obtener(STORE_PUNTOS, id);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  await exigirSesionAbierta(actual.sesionId);
  const catalogos = await catalogosConIntegrantes();
  const seccion = (catalogos.secciones || []).find((x) => x.id === actual.seccion);
  if (!actual.tratado) {
    throw new ApiError('VALIDACION', 'El punto debe estar marcado como tratado para registrar su votación.');
  }
  const nueva = validarVotacion(votacion ?? null, catalogos, !seccion?.requiereAcuerdo);
  if (JSON.stringify(nueva) !== JSON.stringify(actual.votacion ?? null)) {
    await guardar(STORE_PUNTOS, { ...actual, votacion: nueva, version: actual.version + 1, modificadoEn: new Date().toISOString() });
  }
  return puntoArmado(actual.sesionId, id);
}

export async function listarHistorialPunto(puntoId) {
  if (esPuntoFijo(puntoId)) return [];
  const punto = (await obtener(STORE_PUNTOS, puntoId)) ?? (await obtener(STORE_PAPELERA, puntoId));
  if (!punto) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  if (punto.confidencial && !puedeVerConfidencial()) return [];
  if (punto.sesionId && !puedeVerLista(await obtener(STORE_SESIONES, punto.sesionId))) return [];
  const eventos = (await obtenerTodos(STORE_HISTORIAL)).filter((e) => e.puntoId === puntoId);
  if (!eventos.some((e) => e.accion === 'creado')) eventos.push(eventoCreacionSintetico(punto));
  return eventos.sort((a, b) => (a.creadoEn < b.creadoEn ? 1 : -1));
}

export async function marcarPuntos(sesionId, tratado) {
  exigirEscritura();
  if (typeof tratado !== 'boolean') throw new ApiError('VALIDACION', 'El valor de "tratado" debe ser verdadero o falso.');
  await exigirSesionAbierta(sesionId);
  const lista = await armarPuntos(sesionId);
  const ahora = new Date().toISOString();
  const cambiados = (await obtenerTodos(STORE_PUNTOS))
    .filter((p) => p.sesionId === sesionId && !!p.tratado !== tratado)
    .map((p) => ({ ...p, tratado, version: p.version + 1, modificadoEn: ahora }));
  const clavesFijas = lista.filter((p) => p.fijo && !p.encabezado).map((p) => analizarPuntoFijo(p.id).clave);
  const sesion = await obtener(STORE_SESIONES, sesionId);
  const hayFijosPorCambiar = clavesFijas.some((c) => (sesion.fijosTratados?.[c] ?? true) !== tratado);
  await escribirVarios({
    poner: [
      ...cambiados.map((valor) => ({ store: STORE_PUNTOS, valor })),
      ...(hayFijosPorCambiar
        ? [{
            store: STORE_SESIONES,
            valor: { ...sesion, fijosTratados: { ...(sesion.fijosTratados ?? {}), ...Object.fromEntries(clavesFijas.map((c) => [c, tratado])) } },
          }]
        : []),
    ],
  });
  return armarPuntos(sesionId);
}

export async function eliminarPunto(id) {
  exigirEscritura();
  exigirNoFijo(id);
  const actual = await obtener(STORE_PUNTOS, id);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  exigirListaAbierta(await exigirSesionAbierta(actual.sesionId));
  const ahora = new Date().toISOString();
  await escribirVarios({
    poner: [
      { store: STORE_PAPELERA, valor: aPapelera(actual, 'eliminado', ahora) },
      { store: STORE_HISTORIAL, valor: nuevoEventoPunto(id, 'eliminado', null, ahora) },
    ],
    borrar: [{ store: STORE_PUNTOS, id }, { store: STORE_AVISOS_EDICION, id }],
  });
}

export async function moverABorradores(id) {
  exigirEscritura();
  exigirNoFijo(id);
  const actual = await obtener(STORE_PUNTOS, id);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  exigirListaAbierta(await exigirSesionAbierta(actual.sesionId));
  const entrada = { ...aPapelera(actual, 'borrador', new Date().toISOString()), sesionOrigenId: null, votacion: null };
  await escribirVarios({
    poner: [{ store: STORE_PAPELERA, valor: entrada }],
    borrar: [{ store: STORE_PUNTOS, id }, { store: STORE_AVISOS_EDICION, id }],
  });
  return (await armarPapelera()).find((p) => p.id === id);
}

export async function adjuntarArchivos(puntoId, archivos, opciones = {}) {
  exigirEscritura();
  exigirNoFijo(puntoId);
  const actual = await obtener(STORE_PUNTOS, puntoId);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  await exigirSesionAbierta(actual.sesionId);
  const nuevos = entradasDeArchivos(Array.from(archivos || []));
  validarArchivos(nuevos, actual.archivos.length);
  const ordenBase = Math.max(0, ...actual.archivos.map((a, i) => a.orden ?? i + 1));
  const { registros, metadatos } = prepararArchivos(puntoId, nuevos, ordenBase, !!opciones.informativo);
  const punto = {
    ...actual,
    archivos: [...actual.archivos, ...metadatos],
    version: actual.version + 1,
    modificadoEn: new Date().toISOString(),
  };
  await escribirVarios({
    poner: [
      { store: STORE_PUNTOS, valor: punto },
      ...registros.map((valor) => ({ store: STORE_ARCHIVOS, valor })),
    ],
  });
  return puntoArmado(actual.sesionId, puntoId);
}

export async function eliminarArchivo(puntoId, archivoId) {
  exigirEscritura();
  exigirNoFijo(puntoId);
  const actual = await obtener(STORE_PUNTOS, puntoId);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  await exigirSesionAbierta(actual.sesionId);
  if (!actual.archivos.some((a) => a.id === archivoId)) throw new ApiError('NO_ENCONTRADO', 'El archivo no existe.');
  const punto = {
    ...actual,
    archivos: actual.archivos.filter((a) => a.id !== archivoId),
    version: actual.version + 1,
    modificadoEn: new Date().toISOString(),
  };
  await escribirVarios({
    poner: [{ store: STORE_PUNTOS, valor: punto }],
    borrar: [{ store: STORE_ARCHIVOS, id: archivoId }],
  });
  return puntoArmado(actual.sesionId, puntoId);
}

export async function renombrarArchivo(puntoId, archivoId, nombre) {
  exigirEscritura();
  exigirNoFijo(puntoId);
  const actual = await obtener(STORE_PUNTOS, puntoId);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  await exigirSesionAbierta(actual.sesionId);
  const archivo = actual.archivos.find((a) => a.id === archivoId);
  if (!archivo) throw new ApiError('NO_ENCONTRADO', 'El archivo no existe.');
  const registro = await obtener(STORE_ARCHIVOS, archivoId);
  const limpio = validarNuevoNombreArchivo(nombre, archivo.nombre);
  const punto = {
    ...actual,
    archivos: actual.archivos.map((a) => (a.id === archivoId ? { ...a, nombre: limpio } : a)),
    version: actual.version + 1,
    modificadoEn: new Date().toISOString(),
  };
  await escribirVarios({
    poner: [
      { store: STORE_PUNTOS, valor: punto },
      ...(registro ? [{ store: STORE_ARCHIVOS, valor: { ...registro, nombre: limpio } }] : []),
    ],
  });
  return puntoArmado(actual.sesionId, puntoId);
}

export async function renombrarCarpeta(puntoId, ruta, nombre) {
  exigirEscritura();
  exigirNoFijo(puntoId);
  const actual = await obtener(STORE_PUNTOS, puntoId);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  await exigirSesionAbierta(actual.sesionId);
  if (typeof ruta !== 'string') throw new ApiError('VALIDACION', 'Ruta inválida.');
  const ahora = new Date().toISOString();
  if (ruta === '') {
    const vacio = nombre == null || String(nombre).trim() === '';
    const punto = { ...actual, version: actual.version + 1, modificadoEn: ahora };
    if (vacio) delete punto.nombreCarpeta;
    else punto.nombreCarpeta = validarNombreCarpeta(nombre);
    await escribirVarios({ poner: [{ store: STORE_PUNTOS, valor: punto }] });
    return puntoArmado(actual.sesionId, puntoId);
  }
  const dentro = (a, base) => !!a.ruta && (a.ruta === base || a.ruta.startsWith(`${base}/`));
  const afectados = actual.archivos.filter((a) => dentro(a, ruta));
  if (afectados.length === 0) throw new ApiError('NO_ENCONTRADO', 'La carpeta no existe.');
  const segmentos = ruta.split('/');
  const nuevaBase = [...segmentos.slice(0, -1), validarNombreCarpeta(nombre)].join('/');
  if (nuevaBase === ruta) return puntoArmado(actual.sesionId, puntoId);
  if (actual.archivos.some((a) => dentro(a, nuevaBase))) throw new ApiError('ARCHIVO_INVALIDO', 'Ya existe una carpeta con ese nombre.');
  const nuevaRuta = (a) => `${nuevaBase}${a.ruta.slice(ruta.length)}`;
  if (afectados.some((a) => nuevaRuta(a).length > 260)) throw new ApiError('ARCHIVO_INVALIDO', 'La ruta resultante es demasiado larga.');
  const punto = {
    ...actual,
    archivos: actual.archivos.map((a) => (dentro(a, ruta) ? { ...a, ruta: nuevaRuta(a) } : a)),
    version: actual.version + 1,
    modificadoEn: ahora,
  };
  const registros = (await Promise.all(afectados.map((a) => obtener(STORE_ARCHIVOS, a.id)))).filter(Boolean);
  await escribirVarios({
    poner: [
      { store: STORE_PUNTOS, valor: punto },
      ...registros.map((r) => ({ store: STORE_ARCHIVOS, valor: { ...r, ruta: nuevaRuta(r) } })),
    ],
  });
  return puntoArmado(actual.sesionId, puntoId);
}

export async function reordenarArchivos(puntoId, ids) {
  exigirEscritura();
  exigirNoFijo(puntoId);
  const actual = await obtener(STORE_PUNTOS, puntoId);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El punto no existe.');
  await exigirSesionAbierta(actual.sesionId);
  if (!Array.isArray(ids)) throw new ApiError('VALIDACION', 'El orden debe ser una lista de ids.');
  const sueltos = actual.archivos
    .map((a, i) => ({ a, o: a.orden ?? i + 1 }))
    .filter(({ a }) => a.id && !a.ruta && !a.informativo)
    .sort((x, y) => x.o - y.o);
  const mismoConjunto = ids.length === sueltos.length
    && new Set(ids).size === ids.length
    && ids.every((id) => sueltos.some(({ a }) => a.id === id));
  if (!mismoConjunto) throw new ApiError('CONFLICTO', 'Los archivos del punto cambiaron. Recarga e intenta de nuevo.');
  const ranuras = sueltos.map(({ o }) => o);
  const nuevos = new Map(ids.map((id, i) => [id, ranuras[i]]));
  const cambia = sueltos.some(({ a, o }) => nuevos.get(a.id) !== o);
  if (cambia) {
    await guardar(STORE_PUNTOS, {
      ...actual,
      archivos: actual.archivos.map((a) => (nuevos.has(a.id) ? { ...a, orden: nuevos.get(a.id) } : a)),
      version: actual.version + 1,
      modificadoEn: new Date().toISOString(),
    });
  }
  return puntoArmado(actual.sesionId, puntoId);
}

export async function descargarArchivo(archivoId) {
  const registro = await obtener(STORE_ARCHIVOS, archivoId);
  if (!registro) throw new ApiError('NO_ENCONTRADO', 'El archivo no existe.');
  const punto = await obtener(STORE_PUNTOS, registro.puntoId);
  if (!punto) {
    if (!(await obtener(STORE_PAPELERA, registro.puntoId))) throw new ApiError('NO_ENCONTRADO', 'El archivo no existe.');
    exigirDescarga();
    return { nombre: registro.nombre, tipo: registro.tipo, blob: registro.blob };
  }
  if (punto.confidencial && !puedeVerConfidencial()) {
    throw new ApiError('NO_AUTORIZADO', 'No tienes permiso para ver este archivo.');
  }
  if (!puedeVerLista(await obtener(STORE_SESIONES, punto.sesionId))) {
    throw new ApiError('NO_AUTORIZADO', 'La lista de puntos aún no está disponible.');
  }
  return { nombre: registro.nombre, tipo: registro.tipo, blob: registro.blob };
}

export async function reordenarPuntos(sesionId, seccion, ids) {
  exigirEscritura();
  exigirListaAbierta(await exigirSesionAbierta(sesionId));
  const catalogos = await listarCatalogos();
  if (!catalogos.secciones.some((s) => s.id === seccion)) throw new ApiError('VALIDACION', 'Sección inválida.');
  if (!Array.isArray(ids)) throw new ApiError('VALIDACION', 'El orden debe ser una lista de ids.');
  const actuales = (await obtenerTodos(STORE_PUNTOS))
    .filter((p) => p.sesionId === sesionId && p.seccion === seccion)
    .sort(porOrden);
  const mismoConjunto = ids.length === actuales.length
    && new Set(ids).size === ids.length
    && ids.every((id) => actuales.some((p) => p.id === id));
  if (!mismoConjunto) {
    throw new ApiError('CONFLICTO', 'Los puntos de la sección cambiaron. Recarga e intenta de nuevo.');
  }
  const ahora = new Date().toISOString();
  const cambiados = [];
  ids.forEach((id, i) => {
    const actual = actuales.find((p) => p.id === id);
    if (actual.orden === i + 1) return;
    cambiados.push({ ...actual, orden: i + 1, version: actual.version + 1, modificadoEn: ahora });
  });
  await escribirVarios({ poner: cambiados.map((valor) => ({ store: STORE_PUNTOS, valor })) });
  return (await armarPuntos(sesionId)).filter((p) => p.seccion === seccion);
}

export async function listarIntegrantes() {
  const catalogos = await listarCatalogos();
  const lista = await obtenerTodos(STORE_INTEGRANTES);
  return lista
    .sort((a, b) => (a.creadoEn !== b.creadoEn ? (a.creadoEn < b.creadoEn ? -1 : 1) : a.id < b.id ? -1 : 1))
    .map((i) => decorarIntegrante(i, catalogos));
}

export async function crearIntegrante(datos) {
  exigirEscritura();
  const catalogos = await listarCatalogos();
  const existentes = await obtenerTodos(STORE_INTEGRANTES);
  const campos = validarIntegrante(datos, catalogos, existentes);
  exigirEspacioEnQuorum(existentes);
  const ahora = new Date().toISOString();
  const nuevo = { id: crypto.randomUUID(), ...campos, version: 1, creadoEn: ahora, modificadoEn: ahora };
  const otros = campos.presidente
    ? existentes.filter((x) => x.presidente).map((x) => ({ ...x, presidente: false, version: x.version + 1, modificadoEn: ahora }))
    : [];
  await escribirVarios({ poner: [...otros, nuevo].map((valor) => ({ store: STORE_INTEGRANTES, valor })) });
  return decorarIntegrante(nuevo, catalogos);
}

export async function editarIntegrante(id, version, cambios) {
  exigirEscritura();
  const catalogos = await listarCatalogos();
  const existentes = await obtenerTodos(STORE_INTEGRANTES);
  const actual = existentes.find((x) => x.id === id);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El integrante no existe.');
  if (actual.version !== version) {
    throw new ApiError('CONFLICTO', 'El integrante cambió desde que lo cargaste. Recarga e intenta de nuevo.');
  }
  const campos = validarIntegrante({ ...actual, ...cambios }, catalogos, existentes, id);
  const ahora = new Date().toISOString();
  const editado = { ...actual, ...campos, version: actual.version + 1, modificadoEn: ahora };
  const otros = campos.presidente
    ? existentes.filter((x) => x.id !== id && x.presidente).map((x) => ({ ...x, presidente: false, version: x.version + 1, modificadoEn: ahora }))
    : [];
  await escribirVarios({ poner: [...otros, editado].map((valor) => ({ store: STORE_INTEGRANTES, valor })) });
  return decorarIntegrante(editado, catalogos);
}

export async function eliminarIntegrante(id) {
  exigirEscritura();
  const actual = await obtener(STORE_INTEGRANTES, id);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El integrante no existe.');
  const sesiones = await obtenerTodos(STORE_SESIONES);
  const celebradas = new Set(sesiones.filter((s) => s.celebrada).map((s) => s.id));
  const puntos = (await obtenerTodos(STORE_PUNTOS)).filter((p) => p.votacion?.quorum?.includes(id));
  if (puntos.some((p) => celebradas.has(p.sesionId))) {
    throw new ApiError('EN_USO', 'El integrante figura en la votación de una sesión ya celebrada y no se puede eliminar.');
  }
  const ahora = new Date().toISOString();
  const conAusencia = sesiones.filter((s) => !s.celebrada && s.ausentes?.includes(id));
  await escribirVarios({
    poner: [
      ...puntos.map((p) => ({
        store: STORE_PUNTOS,
        valor: { ...p, votacion: { ...p.votacion, quorum: p.votacion.quorum.filter((q) => q !== id) }, version: p.version + 1, modificadoEn: ahora },
      })),
      ...conAusencia.map((s) => ({
        store: STORE_SESIONES,
        valor: { ...s, ausentes: s.ausentes.filter((a) => a !== id), version: s.version + 1 },
      })),
    ],
    borrar: [{ store: STORE_INTEGRANTES, id }],
  });
}

function asistenciaDe(sesion, integrantes) {
  const ausentes = sesion.ausentes ?? [];
  return integrantes.map((i) => ({ integranteId: i.id, presente: !ausentes.includes(i.id) }));
}

export async function listarAsistencia(sesionId) {
  const sesion = await obtener(STORE_SESIONES, sesionId);
  if (!sesion) throw new ApiError('NO_ENCONTRADO', 'La sesión no existe.');
  if (sesion.asistentes) return sesion.asistentes.map(({ integranteId, presente }) => ({ integranteId, presente }));
  return asistenciaDe(sesion, await listarIntegrantes());
}

export async function registrarAsistencia(sesionId, integranteId, presente) {
  exigirEscritura();
  if (typeof presente !== 'boolean') throw new ApiError('VALIDACION', 'El valor de "presente" debe ser verdadero o falso.');
  const sesion = await exigirSesionAbierta(sesionId);
  const integrantes = await listarIntegrantes();
  if (!integrantes.some((i) => i.id === integranteId)) throw new ApiError('NO_ENCONTRADO', 'El integrante no existe.');
  const ausentes = (sesion.ausentes ?? []).filter((a) => a !== integranteId);
  const nuevos = presente ? ausentes : [...ausentes, integranteId];
  if (nuevos.length !== (sesion.ausentes ?? []).length || nuevos.some((a, i) => a !== (sesion.ausentes ?? [])[i])) {
    await guardar(STORE_SESIONES, { ...sesion, ausentes: nuevos, version: sesion.version + 1 });
  }
  return asistenciaDe({ ausentes: nuevos }, integrantes);
}

const ID_SECRETARIO = 'seple';

export async function obtenerSecretarioEjecutivo() {
  const actual = await obtener(STORE_SECRETARIO, ID_SECRETARIO);
  if (!actual) return null;
  const secretario = { ...actual };
  delete secretario.id;
  return secretario;
}

export async function guardarSecretarioEjecutivo(datos) {
  exigirEscritura();
  const catalogos = await listarCatalogos();
  const campos = validarSecretario(datos, catalogos);
  const actual = await obtener(STORE_SECRETARIO, ID_SECRETARIO);
  const nuevo = { id: ID_SECRETARIO, ...campos, version: (actual?.version ?? 0) + 1, modificadoEn: new Date().toISOString() };
  await guardar(STORE_SECRETARIO, nuevo);
  return obtenerSecretarioEjecutivo();
}

export async function eliminarSecretarioEjecutivo() {
  exigirEscritura();
  await escribirVarios({ borrar: [{ store: STORE_SECRETARIO, id: ID_SECRETARIO }] });
}

function conCuerpo(registro) {
  return { ...registro, cuerpo: textoPlanoDeDoc(registro.cuerpoDoc) };
}

function porNombre(a, b) {
  return a.nombre.localeCompare(b.nombre, 'es');
}

async function crearRegistroCorreo(store, campos) {
  const ahora = new Date().toISOString();
  const nuevo = { id: crypto.randomUUID(), ...campos, version: 1, creadoEn: ahora, modificadoEn: ahora };
  await guardar(store, nuevo);
  return nuevo;
}

async function eliminarRegistroCorreo(store, id, etiqueta) {
  exigirEscritura();
  if (!(await obtener(store, id))) throw new ApiError('NO_ENCONTRADO', `${etiqueta} no existe.`);
  await escribirVarios({ borrar: [{ store, id }] });
}

export async function listarContactosCorreo() {
  return (await obtenerTodos(STORE_CONTACTOS_CORREO)).sort(porNombre);
}

export async function crearContactoCorreo(datos) {
  exigirEscritura();
  const campos = validarContactoCorreo(datos, await obtenerTodos(STORE_CONTACTOS_CORREO));
  return crearRegistroCorreo(STORE_CONTACTOS_CORREO, campos);
}

export function eliminarContactoCorreo(id) {
  return eliminarRegistroCorreo(STORE_CONTACTOS_CORREO, id, 'El contacto');
}

export async function listarPlantillasCorreo() {
  return (await obtenerTodos(STORE_PLANTILLAS_CORREO)).sort(porNombre).map(conCuerpo);
}

export async function crearPlantillaCorreo(datos) {
  exigirEscritura();
  const campos = validarPlantillaCorreo(datos, await obtenerTodos(STORE_PLANTILLAS_CORREO));
  return conCuerpo(await crearRegistroCorreo(STORE_PLANTILLAS_CORREO, campos));
}

export function eliminarPlantillaCorreo(id) {
  return eliminarRegistroCorreo(STORE_PLANTILLAS_CORREO, id, 'La plantilla');
}

export async function listarListasCorreo() {
  return (await obtenerTodos(STORE_LISTAS_CORREO)).sort(porNombre);
}

export async function crearListaCorreo(datos) {
  exigirEscritura();
  const campos = validarListaCorreo(datos, await obtenerTodos(STORE_LISTAS_CORREO));
  return crearRegistroCorreo(STORE_LISTAS_CORREO, campos);
}

export function eliminarListaCorreo(id) {
  return eliminarRegistroCorreo(STORE_LISTAS_CORREO, id, 'La lista');
}

export function listarCorreosRemitentes() {
  return obtenerTodos(STORE_CORREOS_REMITENTES);
}

export async function guardarCorreoRemitente(remitenteId, correo) {
  exigirEscritura();
  const limpio = validarCorreoRemitente(remitenteId, correo, await listarCatalogos());
  if (!limpio) {
    await escribirVarios({ borrar: [{ store: STORE_CORREOS_REMITENTES, id: remitenteId }] });
    return null;
  }
  const actual = await obtener(STORE_CORREOS_REMITENTES, remitenteId);
  const ahora = new Date().toISOString();
  const registro = {
    remitenteId,
    correo: limpio,
    version: (actual?.version ?? 0) + 1,
    creadoEn: actual?.creadoEn ?? ahora,
    modificadoEn: ahora,
  };
  await guardar(STORE_CORREOS_REMITENTES, registro);
  return registro;
}

export async function listarCorreosEnviados() {
  return (await obtenerTodos(STORE_CORREOS_ENVIADOS)).sort((a, b) => (a.enviadoEn < b.enviadoEn ? 1 : -1)).map(conCuerpo);
}

export async function enviarCorreo(datos) {
  exigirEscritura();
  const envio = validarEnvioCorreo(datos);
  await exigirSesionAbierta(envio.sesionId);
  if (await estadoDeSesion(envio.sesionId) !== 'proxima') {
    throw new ApiError('SESION_NO_PROXIMA', 'Solo se pueden enviar correos desde la sesión próxima.');
  }
  const adjuntos = [];
  for (const archivoId of envio.archivosPunto) {
    const registro = await obtener(STORE_ARCHIVOS, archivoId);
    const punto = registro && await obtener(STORE_PUNTOS, registro.puntoId);
    if (!punto) throw new ApiError('NO_ENCONTRADO', 'Un archivo adjunto ya no existe.');
    if (punto.confidencial && !puedeVerConfidencial()) {
      throw new ApiError('NO_AUTORIZADO', 'No tienes permiso para adjuntar un archivo de un punto confidencial.');
    }
    adjuntos.push({ nombre: registro.nombre, tamano: registro.blob?.size ?? 0 });
  }
  envio.archivosExternos.forEach((f) => adjuntos.push({ nombre: f.name, tamano: f.size }));
  await new Promise((resolver) => setTimeout(resolver, 400));
  const ahora = new Date().toISOString();
  const { id, nombre } = usuarioActual();
  const enviado = {
    id: crypto.randomUUID(),
    sesionId: envio.sesionId,
    para: envio.para,
    cc: envio.cc,
    cco: envio.cco,
    asunto: envio.asunto,
    cuerpoDoc: envio.cuerpoDoc,
    adjuntos,
    enviadoEn: ahora,
    enviadoPor: { id, nombre },
    version: 1,
    creadoEn: ahora,
    modificadoEn: ahora,
  };
  await guardar(STORE_CORREOS_ENVIADOS, enviado);
  return conCuerpo(enviado);
}

export async function listarAvisosEdicion(sesionId) {
  if (usuarioActual().rol !== 'administrador') return [];
  const avisos = (await obtenerTodos(STORE_AVISOS_EDICION)).filter((a) => a.sesionId === sesionId);
  if (avisos.length === 0) return [];
  const puntos = await armarPuntos(sesionId);
  return avisos
    .sort((a, b) => (a.creadoEn < b.creadoEn ? -1 : 1))
    .map((a) => ({ ...a, numero: puntos.find((p) => p.id === a.puntoId)?.numero ?? null }));
}

export async function enviarAvisoEdicion(id) {
  exigirEscritura();
  const aviso = await obtener(STORE_AVISOS_EDICION, id);
  if (!aviso) throw new ApiError('NO_ENCONTRADO', 'El aviso no existe.');
  if (!(await obtener(STORE_CORREOS_REMITENTES, aviso.remitenteId))?.correo) {
    const remitente = (await listarCatalogos()).remitentes?.find((r) => r.id === aviso.remitenteId);
    throw new ApiError('SIN_CORREO_REMITENTE', `${remitente?.nombre ?? 'El remitente'} no tiene un correo vinculado.`);
  }
  await new Promise((resolver) => setTimeout(resolver, 300));
  await escribirVarios({ borrar: [{ store: STORE_AVISOS_EDICION, id }] });
}

export async function descartarAvisoEdicion(id) {
  exigirEscritura();
  if (!(await obtener(STORE_AVISOS_EDICION, id))) throw new ApiError('NO_ENCONTRADO', 'El aviso no existe.');
  await escribirVarios({ borrar: [{ store: STORE_AVISOS_EDICION, id }] });
}

const VERSION_PUBLICACION = 2;

function sinCampo(objeto, campo) {
  const copia = { ...objeto };
  delete copia[campo];
  return copia;
}

function puntoPublicable(p) {
  if (!p.confidencial) return p;
  return {
    ...p, contenidoDoc: docDesdeTexto('CONFIDENCIAL'), acuerdoDoc: docDesdeTexto(''), introDoc: null, puenteDoc: null,
    bloquesActa: [], considerandosFijos: [], archivos: [], votacion: null, nombreCarpeta: null,
  };
}

export async function exportarPublicacion() {
  exigirEscritura();
  const sesiones = await obtenerTodos(STORE_SESIONES);
  const puntos = await obtenerTodos(STORE_PUNTOS);
  const abiertos = new Set(puntos.filter((p) => !p.confidencial).map((p) => p.id));
  const historial = (await obtenerTodos(STORE_HISTORIAL)).filter((e) => abiertos.has(e.puntoId));
  const binarios = (await obtenerTodos(STORE_ARCHIVOS)).filter((a) => abiertos.has(a.puntoId));
  return {
    version: VERSION_PUBLICACION,
    publicadoEn: new Date().toISOString(),
    publicadoPor: usuarioActual().nombre ?? usuarioActual().id,
    claveSesiones: STORE_SESIONES,
    general: {
      [STORE_CALENDARIOS]: await obtenerTodos(STORE_CALENDARIOS),
      [STORE_INTEGRANTES]: await obtenerTodos(STORE_INTEGRANTES),
      [STORE_SECRETARIO]: await obtenerTodos(STORE_SECRETARIO),
      [STORE_CATALOGOS]: await obtenerTodos(STORE_CATALOGOS),
    },
    sesiones: sesiones.map((s) => {
      const propios = puntos.filter((p) => p.sesionId === s.id);
      const ids = new Set(propios.map((p) => p.id));
      return {
        id: s.id,
        [STORE_SESIONES]: [s],
        [STORE_PUNTOS]: propios.map(puntoPublicable),
        [STORE_HISTORIAL]: historial.filter((e) => ids.has(e.puntoId)),
        [STORE_ARCHIVOS]: binarios.filter((a) => ids.has(a.puntoId)).map((a) => sinCampo(a, 'blob')),
      };
    }),
    archivos: binarios.map((a) => ({ id: a.id, blob: a.blob })),
  };
}

export async function cargarPublicacion(paquete) {
  if (usuarioActual().rol !== 'lector') {
    throw new ApiError('NO_AUTORIZADO', 'Solo un lector puede cargar una publicación.');
  }
  return reemplazarConPublicacion(paquete);
}

export async function restaurarPublicacion(paquete) {
  exigirEscritura();
  return reemplazarConPublicacion(paquete);
}

async function reemplazarConPublicacion(paquete) {
  if (paquete?.version !== VERSION_PUBLICACION || !paquete.general || !Array.isArray(paquete.sesiones) || !Array.isArray(paquete.archivos)) {
    throw new ApiError('VALIDACION', 'La publicación no es válida o es de otra versión de SIGEP.');
  }
  if (!Array.isArray(paquete.general[STORE_CATALOGOS]) || paquete.general[STORE_CATALOGOS].length === 0) {
    throw new ApiError('VALIDACION', 'La publicación no trae los catálogos.');
  }
  const juntar = (store) => paquete.sesiones.flatMap((s) => s[store] ?? []);
  const blobs = new Map(paquete.archivos.map((a) => [a.id, a.blob]));
  const registros = juntar(STORE_ARCHIVOS).filter((r) => blobs.has(r.id)).map((r) => ({ ...r, blob: blobs.get(r.id) }));
  await reemplazarTodo({
    ...paquete.general,
    [STORE_SESIONES]: juntar(STORE_SESIONES),
    [STORE_PUNTOS]: juntar(STORE_PUNTOS),
    [STORE_HISTORIAL]: juntar(STORE_HISTORIAL),
    [STORE_ARCHIVOS]: registros,
  });
  return { publicadoEn: paquete.publicadoEn };
}

export function suscribirCambios(fn) {
  return alCambiar(fn);
}
