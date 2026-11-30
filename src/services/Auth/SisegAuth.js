const URL_SISEG = (import.meta.env.VITE_SISEG_URL ?? '').replace(/\/$/, '');
const CLAVE_SESION = 'sigep-siseg';
const MINUTO = 60000;
const INACTIVIDAD = 30 * MINUTO;
const AVISO = 28 * MINUTO;
const RENOVACION = 90 * MINUTO;
const REVISION = 1000;
const EVENTOS_ACTIVIDAD = ['pointerdown', 'keydown', 'wheel'];
const RECHAZOS = [400, 401, 403];
const MENSAJE_FIN = 'La sesión terminó. Inicia sesión de nuevo.';

let sesion = null;
let actividad = 0;
let temporizador = null;
let renovando = false;
let proximoIntento = 0;
let enAviso = false;
let observador = null;

function contenidoDe(token) {
  try {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

function guardar() {
  sessionStorage.setItem(CLAVE_SESION, JSON.stringify({ ...sesion, actividad }));
}

function avisar(valor) {
  if (enAviso === valor) return;
  enAviso = valor;
  observador?.alAvisar(valor);
}

function registrarActividad() {
  if (!sesion || enAviso) return;
  const ahora = Date.now();
  if (ahora - actividad >= INACTIVIDAD) return;
  const guardado = actividad;
  actividad = ahora;
  if (ahora - guardado > 5000) guardar();
}

function limpiar() {
  sesion = null;
  clearInterval(temporizador);
  temporizador = null;
  EVENTOS_ACTIVIDAD.forEach((e) => window.removeEventListener(e, registrarActividad, true));
  sessionStorage.removeItem(CLAVE_SESION);
  avisar(false);
}

function terminar(mensaje) {
  limpiar();
  observador?.alTerminar(mensaje);
}

function vencida() {
  return Boolean(sesion.expira && Date.now() >= sesion.expira);
}

function revisar() {
  if (!sesion) return;
  const ahora = Date.now();
  const inactivo = ahora - actividad;
  if (inactivo >= INACTIVIDAD) return terminar('La sesión se cerró por inactividad.');
  if (vencida()) return terminar(MENSAJE_FIN);
  avisar(inactivo >= AVISO);
  if (ahora - sesion.obtenido >= RENOVACION && ahora >= proximoIntento) renovar();
}

function arrancar() {
  clearInterval(temporizador);
  temporizador = setInterval(revisar, REVISION);
  EVENTOS_ACTIVIDAD.forEach((e) => window.addEventListener(e, registrarActividad, { capture: true, passive: true }));
}

async function pedirToken(ruta, cuerpo) {
  if (!URL_SISEG) throw new Error('Falta configurar VITE_SISEG_URL.');
  let respuesta;
  try {
    respuesta = await fetch(`${URL_SISEG}${ruta}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(cuerpo),
    });
  } catch {
    throw new Error('No se pudo contactar a SISEG. Intenta de nuevo más tarde.');
  }
  if (RECHAZOS.includes(respuesta.status)) {
    const error = new Error('Usuario o contraseña incorrectos.');
    error.rechazado = true;
    throw error;
  }
  if (!respuesta.ok) throw new Error('SISEG respondió con un error. Intenta de nuevo más tarde.');
  const texto = await respuesta.text();
  let token;
  try {
    token = JSON.parse(texto);
  } catch {
    token = texto.trim();
  }
  const contenido = typeof token === 'string' ? contenidoDe(token) : null;
  if (!contenido) throw new Error('SISEG devolvió una respuesta inesperada.');
  return { token, obtenido: Date.now(), expira: contenido.exp ? contenido.exp * 1000 : null };
}

async function renovar() {
  if (renovando) return;
  renovando = true;
  const anterior = sesion;
  proximoIntento = Date.now() + MINUTO;
  const u = new Date(actividad);
  try {
    const nueva = await pedirToken('/jwt/refrescar', {
      UltimaActividad: {
        Anio: u.getUTCFullYear(), Mes: u.getUTCMonth() + 1, Dia: u.getUTCDate(),
        Hora: u.getUTCHours(), Minuto: u.getUTCMinutes(), Segundo: u.getUTCSeconds(),
      },
      Token: anterior.token,
    });
    if (sesion === anterior) {
      sesion = nueva;
      guardar();
    }
  } catch (e) {
    if (e.rechazado && sesion === anterior) terminar(MENSAJE_FIN);
  } finally {
    renovando = false;
  }
}

export async function iniciarSesion(usuario, clave) {
  sesion = await pedirToken('/jwt', { Usuario: usuario.trim(), Clave: clave, Captcha: '' });
  actividad = Date.now();
  guardar();
  arrancar();
  return identidadActual();
}

export async function restaurarSesion() {
  let guardada;
  try {
    guardada = JSON.parse(sessionStorage.getItem(CLAVE_SESION));
  } catch {
    guardada = null;
  }
  if (!guardada?.token || !contenidoDe(guardada.token)) return null;
  sesion = { token: guardada.token, obtenido: guardada.obtenido, expira: guardada.expira };
  actividad = guardada.actividad;
  if (Date.now() - actividad >= INACTIVIDAD || vencida()) {
    limpiar();
    return null;
  }
  arrancar();
  return identidadActual();
}

export async function cerrarSesion() {
  limpiar();
}

export function identidadActual() {
  if (!sesion) return null;
  const contenido = contenidoDe(sesion.token);
  const expediente = Number(contenido.expediente);
  return { origen: 'siseg', expediente, nombre: contenido.name ?? `Expediente ${expediente}`, correo: '' };
}

export async function obtenerToken() {
  return sesion?.token ?? null;
}

export function observarSesion(manejadores) {
  observador = manejadores;
  return () => { if (observador === manejadores) observador = null; };
}

export function continuarSesion() {
  if (!sesion) return;
  actividad = Date.now();
  guardar();
  avisar(false);
}
