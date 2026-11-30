import { ApiError } from '../ApiError.js';
import { fijarUsuario } from './reglas.js';
import * as operaciones from './operaciones.js';
import * as usuarios from './usuarios.js';

const ROLES_NEGOCIO = ['administrador', 'lector'];
const ROLES_GESTION = ['administrador-ti', 'administrador'];

function conRol(roles, operacion) {
  return async (...argumentos) => {
    const usuario = await usuarios.obtenerUsuario();
    fijarUsuario(usuario);
    if (!roles.includes(usuario.rol)) {
      throw new ApiError('NO_AUTORIZADO', 'No tienes permiso para realizar esta operación.');
    }
    return operacion(...argumentos);
  };
}

const negocio = (operacion) => conRol(ROLES_NEGOCIO, operacion);
const gestion = (operacion) => conRol(ROLES_GESTION, operacion);

export const obtenerUsuario = usuarios.obtenerUsuario;
export const listarUsuarios = gestion(usuarios.listarUsuarios);
export const registrarUsuario = gestion(usuarios.registrarUsuario);
export const editarUsuario = gestion(usuarios.editarUsuario);
export const listarBitacoraAccesos = gestion(usuarios.listarBitacoraAccesos);
export const listarCatalogos = negocio(operaciones.listarCatalogos);
export const listarSesiones = negocio(operaciones.listarSesiones);
export const crearSesiones = negocio(operaciones.crearSesiones);
export const celebrarSesion = negocio(operaciones.celebrarSesion);
export const comenzarSesion = negocio(operaciones.comenzarSesion);
export const editarHorario = negocio(operaciones.editarHorario);
export const editarBloqueActa = negocio(operaciones.editarBloqueActa);
export const restablecerBloqueActa = negocio(operaciones.restablecerBloqueActa);
export const listarAsistencia = negocio(operaciones.listarAsistencia);
export const registrarAsistencia = negocio(operaciones.registrarAsistencia);
export const listarFechasExtraordinaria = negocio(operaciones.listarFechasExtraordinaria);
export const crearSesionExtraordinaria = negocio(operaciones.crearSesionExtraordinaria);
export const eliminarSesion = negocio(operaciones.eliminarSesion);
export const establecerListaCerrada = negocio(operaciones.establecerListaCerrada);
export const establecerNumeroSesion = negocio(operaciones.establecerNumeroSesion);
export const obtenerCalendario = negocio(operaciones.obtenerCalendario);
export const generarCalendarioAnual = negocio(operaciones.generarCalendarioAnual);
export const resumenArchivoCalendario = negocio(operaciones.resumenArchivoCalendario);
export const listarGeneraciones = negocio(operaciones.listarGeneraciones);
export const agregarAsueto = negocio(operaciones.agregarAsueto);
export const quitarAsueto = negocio(operaciones.quitarAsueto);
export const agregarVacaciones = negocio(operaciones.agregarVacaciones);
export const quitarVacaciones = negocio(operaciones.quitarVacaciones);
export const listarPuntos = negocio(operaciones.listarPuntos);
export const crearPunto = negocio(operaciones.crearPunto);
export const editarPunto = negocio(operaciones.editarPunto);
export const eliminarPunto = negocio(operaciones.eliminarPunto);
export const retirarPunto = negocio(operaciones.retirarPunto);
export const restaurarPunto = negocio(operaciones.restaurarPunto);
export const trasladarPunto = negocio(operaciones.trasladarPunto);
export const listarPapelera = negocio(operaciones.listarPapelera);
export const guardarPuntoBorrador = negocio(operaciones.guardarPuntoBorrador);
export const editarPuntoBorrador = negocio(operaciones.editarPuntoBorrador);
export const eliminarPuntoBorrador = negocio(operaciones.eliminarPuntoBorrador);
export const moverABorradores = negocio(operaciones.moverABorradores);
export const reordenarPuntos = negocio(operaciones.reordenarPuntos);
export const marcarPunto = negocio(operaciones.marcarPunto);
export const marcarPuntos = negocio(operaciones.marcarPuntos);
export const enviarEngrose = negocio(operaciones.enviarEngrose);
export const registrarVotacion = negocio(operaciones.registrarVotacion);
export const listarIntegrantes = negocio(operaciones.listarIntegrantes);
export const crearIntegrante = negocio(operaciones.crearIntegrante);
export const editarIntegrante = negocio(operaciones.editarIntegrante);
export const eliminarIntegrante = negocio(operaciones.eliminarIntegrante);
export const obtenerSecretarioEjecutivo = negocio(operaciones.obtenerSecretarioEjecutivo);
export const guardarSecretarioEjecutivo = negocio(operaciones.guardarSecretarioEjecutivo);
export const eliminarSecretarioEjecutivo = negocio(operaciones.eliminarSecretarioEjecutivo);
export const adjuntarArchivos = negocio(operaciones.adjuntarArchivos);
export const eliminarArchivo = negocio(operaciones.eliminarArchivo);
export const renombrarArchivo = negocio(operaciones.renombrarArchivo);
export const renombrarCarpeta = negocio(operaciones.renombrarCarpeta);
export const reordenarArchivos = negocio(operaciones.reordenarArchivos);
export const descargarArchivo = negocio(operaciones.descargarArchivo);
export const listarContactosCorreo = negocio(operaciones.listarContactosCorreo);
export const crearContactoCorreo = negocio(operaciones.crearContactoCorreo);
export const eliminarContactoCorreo = negocio(operaciones.eliminarContactoCorreo);
export const listarPlantillasCorreo = negocio(operaciones.listarPlantillasCorreo);
export const crearPlantillaCorreo = negocio(operaciones.crearPlantillaCorreo);
export const eliminarPlantillaCorreo = negocio(operaciones.eliminarPlantillaCorreo);
export const listarListasCorreo = negocio(operaciones.listarListasCorreo);
export const crearListaCorreo = negocio(operaciones.crearListaCorreo);
export const eliminarListaCorreo = negocio(operaciones.eliminarListaCorreo);
export const listarCorreosRemitentes = negocio(operaciones.listarCorreosRemitentes);
export const guardarCorreoRemitente = negocio(operaciones.guardarCorreoRemitente);
export const listarCorreosEnviados = negocio(operaciones.listarCorreosEnviados);
export const enviarCorreo = negocio(operaciones.enviarCorreo);
export const listarAvisosEdicion = negocio(operaciones.listarAvisosEdicion);
export const enviarAvisoEdicion = negocio(operaciones.enviarAvisoEdicion);
export const descartarAvisoEdicion = negocio(operaciones.descartarAvisoEdicion);
export const listarHistorialPunto = negocio(operaciones.listarHistorialPunto);
