import * as siseg from './SisegAuth.js';
import * as entra from './EntraAuth.js';

const CLAVE_ACCESO = 'sigep-acceso';
const ACCESOS = { siseg, entra };

let acceso = null;

function recordar(nombre) {
  acceso = nombre ? ACCESOS[nombre] : null;
  if (nombre) sessionStorage.setItem(CLAVE_ACCESO, nombre);
  else sessionStorage.removeItem(CLAVE_ACCESO);
}

export async function restaurarSesion() {
  const nombre = sessionStorage.getItem(CLAVE_ACCESO);
  if (!Object.hasOwn(ACCESOS, nombre ?? '')) return null;
  const identidad = await ACCESOS[nombre].restaurarSesion();
  recordar(identidad ? nombre : null);
  return identidad;
}

export async function iniciarSesionSiseg(usuario, clave) {
  const identidad = await siseg.iniciarSesion(usuario, clave);
  recordar('siseg');
  return identidad;
}

export async function iniciarSesionEntra() {
  const identidad = await entra.iniciarSesion();
  recordar('entra');
  return identidad;
}

export async function cerrarSesion() {
  const anterior = acceso;
  recordar(null);
  if (anterior) await anterior.cerrarSesion();
}

export function identidadActual() {
  return acceso?.identidadActual() ?? null;
}

export async function obtenerToken() {
  return acceso ? acceso.obtenerToken() : null;
}

export const observarSesion = siseg.observarSesion;
export const continuarSesion = siseg.continuarSesion;
