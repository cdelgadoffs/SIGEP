const DB_NAME = 'CarpetaPublicacion';
const STORE = 'carpetas';
const INDICE = 'indice.json';
const GENERAL = 'general.json';
const DIR_SESIONES = 'sesiones';
const DIR_ARCHIVOS = 'archivos';
const DIR_ANTERIOR = 'publicaciones';

export const soportada = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

function abrirDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function pedir(modo, operacion) {
  const db = await abrirDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, modo);
    const req = operacion(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result ?? null);
    tx.onerror = () => reject(tx.error);
  });
}

export const carpetaGuardada = (clave) => pedir('readonly', (s) => s.get(clave));
export const olvidarCarpeta = (clave) => pedir('readwrite', (s) => s.delete(clave));

export async function elegirCarpeta(clave, escritura) {
  const carpeta = await window.showDirectoryPicker({ id: `sigep-${clave}`, mode: escritura ? 'readwrite' : 'read' });
  await pedir('readwrite', (s) => s.put(carpeta, clave));
  return carpeta;
}

export async function tienePermiso(carpeta, escritura, pedirSiFalta) {
  const opciones = { mode: escritura ? 'readwrite' : 'read' };
  if ((await carpeta.queryPermission(opciones)) === 'granted') return true;
  if (!pedirSiFalta) return false;
  return (await carpeta.requestPermission(opciones)) === 'granted';
}

async function escribirArchivo(directorio, nombre, contenido) {
  const archivo = await directorio.getFileHandle(nombre, { create: true });
  const escritor = await archivo.createWritable();
  await escritor.write(contenido);
  await escritor.close();
}

async function nombresEn(directorio) {
  const nombres = [];
  for await (const [nombre, entrada] of directorio.entries()) {
    if (entrada.kind === 'file' && !nombre.endsWith('.crswap')) nombres.push(nombre);
  }
  return nombres;
}

async function leerIndice(carpeta) {
  try {
    const archivo = await (await carpeta.getFileHandle(INDICE)).getFile();
    return JSON.parse(await archivo.text());
  } catch {
    return null;
  }
}

async function leerTexto(directorio, nombre) {
  try {
    return await (await (await directorio.getFileHandle(nombre)).getFile()).text();
  } catch {
    return null;
  }
}

async function escribirSiCambio(directorio, nombre, texto) {
  if ((await leerTexto(directorio, nombre)) === texto) return;
  await escribirArchivo(directorio, nombre, texto);
}

const nombreSesion = (id) => `${id}.json`;

const CAMPOS_SIN_FIRMA = new Set(['listaCerrada', 'version', 'modificadoEn']);

async function huella(texto) {
  const datos = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(datos), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function firmaSesion(sesion, clave) {
  const [registro = {}] = sesion[clave] ?? [];
  const resto = Object.fromEntries(Object.entries(registro).filter(([k]) => !CAMPOS_SIN_FIRMA.has(k)));
  return { cerrada: !!registro.listaCerrada, firma: await huella(JSON.stringify({ ...sesion, [clave]: [resto] })) };
}

export async function escribirPublicacion(carpeta, { archivos, general, sesiones, claveSesiones, ...datos }) {
  const dirSesiones = await carpeta.getDirectoryHandle(DIR_SESIONES, { create: true });
  const dirArchivos = await carpeta.getDirectoryHandle(DIR_ARCHIVOS, { create: true });
  const existentes = new Set(await nombresEn(dirArchivos));
  for (const { id, blob } of archivos) {
    if (!existentes.has(id)) await escribirArchivo(dirArchivos, id, blob);
  }

  await escribirSiCambio(carpeta, GENERAL, JSON.stringify(general, null, 2));
  for (const sesion of sesiones) {
    await escribirSiCambio(dirSesiones, nombreSesion(sesion.id), JSON.stringify(sesion, null, 2));
  }

  const id = datos.publicadoEn.replace(/[:.]/g, '-');
  const ids = sesiones.map((s) => s.id);
  const firmas = { general: await huella(JSON.stringify(general)), sesiones: {} };
  for (const sesion of sesiones) firmas.sesiones[sesion.id] = await firmaSesion(sesion, claveSesiones);
  await escribirArchivo(carpeta, INDICE, JSON.stringify({
    version: datos.version, publicacion: id, publicadoEn: datos.publicadoEn, publicadoPor: datos.publicadoPor, sesiones: ids, firmas,
  }, null, 2));

  const vigentes = new Set(ids.map(nombreSesion));
  for (const nombre of await nombresEn(dirSesiones)) {
    if (!vigentes.has(nombre)) await dirSesiones.removeEntry(nombre).catch(() => {});
  }
  const enUso = new Set(archivos.map((a) => a.id));
  for (const nombre of await nombresEn(dirArchivos)) {
    if (!enUso.has(nombre)) await dirArchivos.removeEntry(nombre).catch(() => {});
  }
  await carpeta.removeEntry(DIR_ANTERIOR, { recursive: true }).catch(() => {});
  return { id, publicadoEn: datos.publicadoEn };
}

export async function ultimaPublicacion(carpeta) {
  const indice = await leerIndice(carpeta);
  return indice?.publicacion && Array.isArray(indice.sesiones) ? indice : null;
}

export async function leerPublicacion(carpeta) {
  const indice = await ultimaPublicacion(carpeta);
  if (!indice) throw new Error('La carpeta no tiene publicaciones de SIGEP.');
  const general = JSON.parse(await leerTexto(carpeta, GENERAL));
  const dirSesiones = await carpeta.getDirectoryHandle(DIR_SESIONES);
  const sesiones = [];
  for (const id of indice.sesiones) {
    sesiones.push(JSON.parse(await leerTexto(dirSesiones, nombreSesion(id))));
  }
  const dirArchivos = await carpeta.getDirectoryHandle(DIR_ARCHIVOS);
  const archivos = [];
  for (const { id } of sesiones.flatMap((s) => s.archivos ?? [])) {
    archivos.push({ id, blob: await (await dirArchivos.getFileHandle(id)).getFile() });
  }
  return { version: indice.version, publicadoEn: indice.publicadoEn, publicadoPor: indice.publicadoPor, general, sesiones, archivos };
}

export function tipoDeCambio(anterior, nuevo) {
  if (!anterior || !nuevo || anterior.general !== nuevo.general) return 'relevante';
  const viejas = anterior.sesiones ?? {};
  const nuevas = nuevo.sesiones ?? {};
  const ids = Object.keys(nuevas);
  if (ids.length !== Object.keys(viejas).length || ids.some((id) => !viejas[id])) return 'relevante';
  let listas = false;
  for (const id of ids) {
    const a = viejas[id];
    const b = nuevas[id];
    if (a.cerrada !== b.cerrada) listas = true;
    else if (b.cerrada && a.firma !== b.firma) return 'relevante';
  }
  return listas ? 'listas' : 'ninguno';
}
