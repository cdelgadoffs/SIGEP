const CLAVE_LOCAL = 'sigep-local-sesion';
const SALIO = 'salio';
const EXPEDIENTES = { administrador: 1001, lector: 1002, 'administrador-ti': 1 };

let actual = null;

function identidadLocal(expediente) {
  return { origen: 'local', expediente, nombre: `Expediente ${expediente}`, correo: '' };
}

function leer() {
  try {
    return sessionStorage.getItem(CLAVE_LOCAL);
  } catch {
    return null;
  }
}

function escribir(valor) {
  try {
    sessionStorage.setItem(CLAVE_LOCAL, valor);
  } catch {
    return;
  }
}

function fijar(expediente) {
  escribir(String(expediente));
  actual = identidadLocal(expediente);
  return actual;
}

export async function restaurarSesion() {
  const guardado = leer();
  if (guardado === SALIO) actual = null;
  else actual = identidadLocal(Number(guardado) || EXPEDIENTES[import.meta.env.VITE_LOCAL_ROL] || EXPEDIENTES.administrador);
  return actual;
}

export async function iniciarSesionSiseg(usuario, clave) {
  if (!/^[1-9]\d{0,8}$/.test(usuario.trim()) || !clave) throw new Error('Usuario o contraseña incorrectos.');
  return fijar(Number(usuario.trim()));
}

export async function iniciarSesionEntra() {
  return fijar(EXPEDIENTES['administrador-ti']);
}

export async function cerrarSesion() {
  escribir(SALIO);
  actual = null;
}

export function identidadActual() {
  return actual;
}

export async function obtenerToken() {
  return actual ? 'token-local' : null;
}

export function observarSesion() {
  return () => {};
}

export function continuarSesion() {}
