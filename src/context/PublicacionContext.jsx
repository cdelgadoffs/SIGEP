import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { exportarPublicacion, cargarPublicacion, suscribirCambios } from '../services/api.js';
import {
  soportada, carpetaGuardada, olvidarCarpeta, elegirCarpeta, tienePermiso, escribirPublicacion, ultimaPublicacion, leerPublicacion,
} from '../services/CarpetaPublicacion.js';
import { guardarCache, obtenerCache } from '../services/SesionIndexedDB.js';

const PublicacionContext = createContext(null);

const ESCRITURA = 'escritura';
const LECTURA = 'lectura';
const CACHE_CARGADA = 'publicacionCargada';
const RETRASO_PUBLICAR = 3000;
const INTERVALO_REVISION = 30000;
const DISPONIBLE = import.meta.env.VITE_API_MODE !== 'real' && soportada();

const mensaje = (e, porOmision) => (e?.name === 'NotFoundError' ? 'La carpeta ya no existe o se movió.' : e?.message || porOmision);

export function PublicacionProvider({ children }) {
  const [escritura, setEscritura] = useState({ carpeta: null, estado: 'cargando', ultima: null, error: '' });
  const [lectura, setLectura] = useState({ carpeta: null, estado: 'cargando', cargada: null, disponible: null, error: '' });
  const temporizador = useRef(null);
  const publicando = useRef(false);
  const pendiente = useRef(false);

  const publicar = useCallback(async (carpeta) => {
    if (publicando.current) {
      pendiente.current = true;
      return;
    }
    publicando.current = true;
    setEscritura((e) => ({ ...e, estado: 'publicando', error: '' }));
    try {
      const ultima = await escribirPublicacion(carpeta, await exportarPublicacion());
      setEscritura((e) => ({ ...e, estado: 'listo', ultima }));
    } catch (e) {
      setEscritura((s) => ({ ...s, estado: 'error', error: mensaje(e, 'No se pudo publicar en la carpeta.') }));
    } finally {
      publicando.current = false;
      if (pendiente.current) {
        pendiente.current = false;
        publicar(carpeta);
      }
    }
  }, []);

  useEffect(() => {
    if (!DISPONIBLE) return undefined;
    let vigente = true;
    (async () => {
      try {
        const carpeta = await carpetaGuardada(ESCRITURA).catch(() => null);
        const permitida = carpeta && await tienePermiso(carpeta, true, false).catch(() => false);
        if (vigente) setEscritura((e) => ({ ...e, carpeta, estado: !carpeta ? 'sin-carpeta' : permitida ? 'listo' : 'reconectar' }));
        const carpetaLectura = await carpetaGuardada(LECTURA).catch(() => null);
        const cargada = await obtenerCache(CACHE_CARGADA).catch(() => null);
        const lecturaPermitida = carpetaLectura && cargada && await tienePermiso(carpetaLectura, false, false).catch(() => false);
        const indice = lecturaPermitida ? await ultimaPublicacion(carpetaLectura).catch(() => null) : null;
        if (vigente) {
          setLectura((l) => ({
            ...l, carpeta: carpetaLectura, cargada,
            estado: lecturaPermitida ? 'listo' : carpetaLectura ? 'reconectar' : 'sin-carpeta',
            disponible: indice && indice.publicacion !== cargada?.id ? indice : null,
          }));
        }
      } catch {
        if (vigente) {
          setEscritura((e) => (e.estado === 'cargando' ? { ...e, estado: 'sin-carpeta' } : e));
          setLectura((l) => (l.estado === 'cargando' ? { ...l, estado: 'sin-carpeta' } : l));
        }
      }
    })();
    return () => { vigente = false; };
  }, []);

  const carpetaEscritura = escritura.estado === 'listo' || escritura.estado === 'publicando' || escritura.estado === 'error' ? escritura.carpeta : null;

  useEffect(() => {
    if (!carpetaEscritura) return undefined;
    const cancelar = suscribirCambios(() => {
      clearTimeout(temporizador.current);
      temporizador.current = setTimeout(() => publicar(carpetaEscritura), RETRASO_PUBLICAR);
    });
    return () => {
      cancelar();
      clearTimeout(temporizador.current);
    };
  }, [carpetaEscritura, publicar]);

  async function vincularCarpeta() {
    const carpeta = await elegirCarpeta(ESCRITURA, true);
    setEscritura({ carpeta, estado: 'listo', ultima: null, error: '' });
    await publicar(carpeta);
  }

  async function reconectarEscritura() {
    if (!(await tienePermiso(escritura.carpeta, true, true))) return;
    setEscritura((e) => ({ ...e, estado: 'listo', error: '' }));
    await publicar(escritura.carpeta);
  }

  async function desvincularCarpeta() {
    await olvidarCarpeta(ESCRITURA);
    setEscritura({ carpeta: null, estado: 'sin-carpeta', ultima: null, error: '' });
  }

  const cargarDesde = useCallback(async (carpeta, id) => {
    const paquete = await leerPublicacion(carpeta, id);
    await cargarPublicacion(paquete);
    const cargada = { id, publicadoEn: paquete.publicadoEn, publicadoPor: paquete.publicadoPor };
    await guardarCache(CACHE_CARGADA, cargada);
    setLectura((l) => ({ ...l, carpeta, estado: 'listo', cargada, disponible: null, error: '' }));
  }, []);

  async function conectarLectura({ elegir }) {
    setLectura((l) => ({ ...l, estado: 'conectando', error: '' }));
    try {
      const carpeta = elegir ? await elegirCarpeta(LECTURA, false) : lectura.carpeta;
      if (!(await tienePermiso(carpeta, false, true))) throw new Error('No se dio permiso para leer la carpeta.');
      const indice = await ultimaPublicacion(carpeta);
      if (!indice) throw new Error('La carpeta no tiene publicaciones de SIGEP. Elige la carpeta que compartió el administrador.');
      if (!elegir && lectura.cargada?.id === indice.publicacion) {
        setLectura((l) => ({ ...l, estado: 'listo', disponible: null }));
        return;
      }
      await cargarDesde(carpeta, indice.publicacion);
    } catch (e) {
      if (e?.name === 'AbortError') {
        setLectura((l) => ({ ...l, estado: l.carpeta ? 'reconectar' : 'sin-carpeta' }));
        return;
      }
      setLectura((l) => ({ ...l, estado: l.carpeta ? 'reconectar' : 'sin-carpeta', error: mensaje(e, 'No se pudo leer la publicación.') }));
    }
  }

  const carpetaLectura = lectura.estado === 'listo' ? lectura.carpeta : null;
  const idCargada = lectura.cargada?.id;

  useEffect(() => {
    if (!carpetaLectura) return undefined;
    const revisar = async () => {
      const indice = await ultimaPublicacion(carpetaLectura).catch(() => null);
      if (indice && indice.publicacion !== idCargada) setLectura((l) => ({ ...l, disponible: indice }));
    };
    const intervalo = setInterval(revisar, INTERVALO_REVISION);
    return () => clearInterval(intervalo);
  }, [carpetaLectura, idCargada]);

  async function aplicarActualizacion() {
    if (!lectura.disponible) return;
    try {
      await cargarDesde(lectura.carpeta, lectura.disponible.publicacion);
    } catch (e) {
      setLectura((l) => ({ ...l, error: mensaje(e, 'La actualización aún se está sincronizando. Intenta en un momento.') }));
    }
  }

  const value = {
    PUBLICACION_DISPONIBLE: DISPONIBLE,
    escritura,
    lectura,
    vincularCarpeta,
    reconectarEscritura,
    desvincularCarpeta,
    publicarAhora: () => escritura.carpeta && publicar(escritura.carpeta),
    conectarLectura,
    aplicarActualizacion,
  };
  return <PublicacionContext.Provider value={value}>{children}</PublicacionContext.Provider>;
}

export function usePublicacion() {
  return useContext(PublicacionContext);
}
