import { createContext, useCallback, useContext, useState } from 'react';
import {
  listarUsuarios, listarBitacoraAccesos, registrarUsuario as registrarEnApi, editarUsuario as editarEnApi,
} from '../services/api.js';

const UsuariosContext = createContext(null);

export function UsuariosProvider({ children }) {
  const [usuarios, setUsuarios] = useState([]);
  const [bitacora, setBitacora] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);

  const refrescarUsuarios = useCallback(async () => {
    try {
      const [lista, eventos] = await Promise.all([listarUsuarios(), listarBitacoraAccesos()]);
      setUsuarios(lista);
      setBitacora(eventos);
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      setCargando(false);
    }
  }, []);

  async function registrarUsuario(datos) {
    await registrarEnApi(datos);
    await refrescarUsuarios();
  }

  async function editarUsuario(id, version, cambios) {
    try {
      await editarEnApi(id, version, cambios);
    } catch (e) {
      if (e.codigo === 'CONFLICTO') await refrescarUsuarios();
      throw e;
    }
    await refrescarUsuarios();
  }

  const value = {
    USUARIOS: usuarios, BITACORA_ACCESOS: bitacora, cargando, error,
    refrescarUsuarios, registrarUsuario, editarUsuario,
  };
  return <UsuariosContext.Provider value={value}>{children}</UsuariosContext.Provider>;
}

export function useUsuarios() {
  return useContext(UsuariosContext);
}
