import { ApiError } from '../ApiError.js';
import { identidadActual } from '../auth.js';
import { ADMINISTRACION_TI } from './semilla.js';
import { STORE_USUARIOS, STORE_BITACORA_ACCESOS, obtenerTodos, obtener, escribirVarios } from './db.js';
import { usuarioActual, validarNuevoUsuario, aplicarCambiosUsuario, validarCambioUsuario, cambiosDeUsuario } from './reglas.js';

export async function obtenerUsuario() {
  const identidad = identidadActual();
  if (!identidad) throw new ApiError('NO_AUTORIZADO', 'Inicia sesión para continuar.');
  const { nombre, correo, origen } = identidad;
  const ti = ADMINISTRACION_TI.find((t) => (origen === 'entra' ? true : t.expediente === identidad.expediente));
  if (ti) return { id: `ti:${ti.clave}`, nombre: ti.nombre, correo, rol: 'administrador-ti', origen };
  const usuario = (await obtenerTodos(STORE_USUARIOS)).find((u) => u.expediente === identidad.expediente);
  if (!usuario?.activo) return { id: `${origen}:${identidad.expediente}`, nombre, correo, rol: null, origen };
  return { id: usuario.id, nombre: usuario.nombre, correo: usuario.correo ?? '', rol: usuario.rol, origen };
}

export async function listarUsuarios() {
  return (await obtenerTodos(STORE_USUARIOS)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

export async function listarBitacoraAccesos() {
  return (await obtenerTodos(STORE_BITACORA_ACCESOS))
    .sort((a, b) => b.secuencia - a.secuencia)
    .map((evento) => {
      const salida = { ...evento };
      delete salida.secuencia;
      return salida;
    });
}

function exigirUnico(todos, datos, id) {
  const repetido = todos.some((u) => u.id !== id
    && (u.expediente === datos.expediente || (datos.correo && u.correo === datos.correo)));
  if (repetido) throw new ApiError('DUPLICADO', 'Ya existe un usuario con ese expediente o correo.');
}

async function guardarConEventos(usuario, cambios, fecha) {
  const autor = usuarioActual();
  const previos = await obtenerTodos(STORE_BITACORA_ACCESOS);
  const ultima = Math.max(0, ...previos.map((e) => e.secuencia));
  await escribirVarios({
    poner: [
      { store: STORE_USUARIOS, valor: usuario },
      ...cambios.map((cambio, i) => ({
        store: STORE_BITACORA_ACCESOS,
        valor: {
          id: `evt_${crypto.randomUUID()}`, secuencia: ultima + i + 1, ...cambio,
          usuarioId: usuario.id, usuarioNombre: usuario.nombre, expediente: usuario.expediente,
          autorId: autor.id, autorNombre: autor.nombre, fecha,
        },
      })),
    ],
  });
  return usuario;
}

export async function registrarUsuario(datos) {
  const nuevo = validarNuevoUsuario(datos, ADMINISTRACION_TI.map((t) => t.expediente));
  exigirUnico(await obtenerTodos(STORE_USUARIOS), nuevo);
  const ahora = new Date().toISOString();
  const autor = usuarioActual().id;
  const usuario = {
    id: `usr_${crypto.randomUUID()}`, ...nuevo, version: 1,
    creadoEn: ahora, creadoPor: autor, modificadoEn: ahora, modificadoPor: autor,
  };
  const { nombre, correo, rol } = nuevo;
  return guardarConEventos(usuario, [{ accion: 'registrado', antes: null, despues: { nombre, correo, rol } }], ahora);
}

export async function editarUsuario(id, version, cambios) {
  const actual = await obtener(STORE_USUARIOS, id);
  if (!actual) throw new ApiError('NO_ENCONTRADO', 'El usuario no existe.');
  if (actual.version !== version) {
    throw new ApiError('CONFLICTO', 'Otra persona modificó estos datos. Vuelve a cargarlos e inténtalo de nuevo.');
  }
  const nuevo = aplicarCambiosUsuario(actual, cambios);
  const todos = await obtenerTodos(STORE_USUARIOS);
  validarCambioUsuario(actual, nuevo, todos);
  exigirUnico(todos, nuevo, id);
  const diferencias = cambiosDeUsuario(actual, nuevo);
  if (diferencias.length === 0) return actual;
  const ahora = new Date().toISOString();
  return guardarConEventos(
    { ...nuevo, version: actual.version + 1, modificadoEn: ahora, modificadoPor: usuarioActual().id }, diferencias, ahora,
  );
}
