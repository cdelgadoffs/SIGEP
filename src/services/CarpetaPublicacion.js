const DB_NAME = 'CarpetaPublicacion';
const STORE = 'carpetas';
const INDICE = 'indice.json';
const DIR_PUBLICACIONES = 'publicaciones';
const DIR_ARCHIVOS = 'archivos';
const CONSERVAR = 2;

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

export async function escribirPublicacion(carpeta, { archivos, ...datos }) {
  const dirPublicaciones = await carpeta.getDirectoryHandle(DIR_PUBLICACIONES, { create: true });
  const dirArchivos = await carpeta.getDirectoryHandle(DIR_ARCHIVOS, { create: true });
  const existentes = new Set(await nombresEn(dirArchivos));
  for (const { id, blob } of archivos) {
    if (!existentes.has(id)) await escribirArchivo(dirArchivos, id, blob);
  }

  const id = datos.publicadoEn.replace(/[:.]/g, '-');
  await escribirArchivo(dirPublicaciones, `${id}.json`, JSON.stringify({ ...datos, archivos: archivos.map((a) => a.id) }));
  const anterior = await leerIndice(carpeta);
  const recientes = [id, ...(anterior?.recientes ?? []).filter((r) => r !== id)].slice(0, CONSERVAR);
  await escribirArchivo(carpeta, INDICE, JSON.stringify({ version: datos.version, publicacion: id, publicadoEn: datos.publicadoEn, publicadoPor: datos.publicadoPor, recientes }));

  const enUso = new Set();
  for (const reciente of recientes) {
    try {
      const contenido = JSON.parse(await (await (await dirPublicaciones.getFileHandle(`${reciente}.json`)).getFile()).text());
      contenido.archivos.forEach((a) => enUso.add(a));
    } catch {
      archivos.forEach((a) => enUso.add(a.id));
    }
  }
  for (const nombre of await nombresEn(dirPublicaciones)) {
    if (!recientes.includes(nombre.replace(/\.json$/, ''))) await dirPublicaciones.removeEntry(nombre).catch(() => {});
  }
  for (const nombre of await nombresEn(dirArchivos)) {
    if (!enUso.has(nombre)) await dirArchivos.removeEntry(nombre).catch(() => {});
  }
  return { id, publicadoEn: datos.publicadoEn };
}

export async function ultimaPublicacion(carpeta) {
  const indice = await leerIndice(carpeta);
  return indice?.publicacion ? indice : null;
}

export async function leerPublicacion(carpeta, id) {
  const dirPublicaciones = await carpeta.getDirectoryHandle(DIR_PUBLICACIONES);
  const datos = JSON.parse(await (await (await dirPublicaciones.getFileHandle(`${id}.json`)).getFile()).text());
  const dirArchivos = await carpeta.getDirectoryHandle(DIR_ARCHIVOS);
  const archivos = [];
  for (const archivoId of datos.archivos) {
    archivos.push({ id: archivoId, blob: await (await dirArchivos.getFileHandle(archivoId)).getFile() });
  }
  return { ...datos, archivos };
}
