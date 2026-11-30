import { createContext, useContext, useEffect, useState } from 'react';
import {
  restaurarSesion, iniciarSesionSiseg, iniciarSesionEntra, cerrarSesion as cerrarSesionEnServicio,
  obtenerToken, observarSesion, continuarSesion,
} from '../services/auth.js';
import { obtenerUsuario } from '../services/api.js';
import { limpiarCliente, limpiarCache, prepararCliente } from '../services/SesionIndexedDB.js';

const AuthContext = createContext(null);

async function cargarUsuario() {
  const usuario = await obtenerUsuario();
  await prepararCliente(`${usuario.id}:${usuario.rol}`).catch(() => {});
  return usuario;
}

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [porExpirar, setPorExpirar] = useState(false);

  useEffect(() => {
    let vigente = true;
    restaurarSesion()
      .then((identidad) => (identidad ? cargarUsuario() : null))
      .then((u) => vigente && setUsuario(u))
      .catch((e) => vigente && setError(e.message || 'No se pudo comprobar la sesión.'))
      .finally(() => vigente && setCargando(false));
    return () => { vigente = false; };
  }, []);

  useEffect(() => observarSesion({
    alAvisar: setPorExpirar,
    alTerminar: (mensaje) => {
      setPorExpirar(false);
      setUsuario(null);
      setError(mensaje);
      limpiarCache().catch(() => {});
    },
  }), []);

  async function iniciar(acceso) {
    setError('');
    try {
      await acceso();
      setUsuario(await cargarUsuario());
    } catch (e) {
      setError(e.message || 'No se pudo iniciar sesión. Verifica tu cuenta institucional e intenta de nuevo.');
    }
  }

  async function cerrarSesion() {
    setError('');
    try {
      await cerrarSesionEnServicio();
    } catch {
      setError('La sesión se cerró en SIGEP, pero no se pudo cerrar en Microsoft.');
    } finally {
      await limpiarCliente().catch(() => {});
      setUsuario(null);
    }
  }

  const rol = usuario?.rol ?? null;
  const esAdministrador = rol === 'administrador';

  const value = {
    usuario, rol, cargando, error,
    puedeEscribir: esAdministrador,
    puedeDescargar: esAdministrador,
    puedeGestionarUsuarios: esAdministrador || rol === 'administrador-ti',
    porExpirar, continuarSesion,
    iniciarSesionSiseg: (cuenta, clave) => iniciar(() => iniciarSesionSiseg(cuenta, clave)),
    iniciarSesionEntra: () => iniciar(iniciarSesionEntra),
    cerrarSesion, obtenerToken,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
