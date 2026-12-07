import { useState } from 'react';
import BotonS from '../../base/BotonS.jsx';
import { useUI } from '../../../context/UIContext.jsx';
import { usePublicacion } from '../../../context/PublicacionContext.jsx';
import '../../../styles/widgets/panelcontrol/CarpetaLocal.css';

const ESTADOS = {
  'sin-carpeta': ['Ninguna carpeta vinculada', ''],
  cargando: ['Comprobando…', ''],
  reconectar: ['El navegador pide permiso otra vez para usar la carpeta.', 'aviso'],
  publicando: ['Publicando…', ''],
  listo: ['Vinculada', 'ok'],
  error: ['', 'error'],
};

function hora(iso) {
  return new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function CarpetaLocal() {
  const { setPanelControlActivo } = useUI();
  const { PUBLICACION_DISPONIBLE, escritura, vincularCarpeta, reconectarEscritura, desvincularCarpeta, publicarAhora } = usePublicacion();
  const [error, setError] = useState('');
  const { carpeta, estado, ultima } = escritura;
  const [texto, tono] = ESTADOS[estado] ?? ESTADOS['sin-carpeta'];

  async function ejecutar(accion) {
    setError('');
    try {
      await accion();
    } catch (e) {
      if (e?.name !== 'AbortError') setError(e?.message || 'No se pudo completar la acción.');
    }
  }

  return (
    <div className="widget-carpeta-local">
      <div className="widget-carpeta-local-volver">
        <BotonS onClick={() => setPanelControlActivo(null)}>Volver</BotonS>
      </div>

      {!PUBLICACION_DISPONIBLE ? (
        <p className="widget-carpeta-local-nota">
          La publicación en carpeta solo está disponible en Edge o Chrome de escritorio y mientras SIGEP trabaja sin servidor.
        </p>
      ) : (
        <>
          <div className="widget-carpeta-local-bloque">
            <span className="widget-carpeta-local-titulo">Carpeta de publicación</span>
            <div className={`widget-carpeta-local-estado ${tono}`}>
              {estado === 'error' ? escritura.error : texto}
              {carpeta && estado !== 'sin-carpeta' && <strong>{carpeta.name}</strong>}
            </div>
            {ultima && <span className="widget-carpeta-local-detalle">Última publicación: {hora(ultima.publicadoEn)}</span>}
            {error && <span className="widget-carpeta-local-error">{error}</span>}
          </div>

          <div className="widget-carpeta-local-acciones">
            {estado === 'sin-carpeta' && <BotonS onClick={() => ejecutar(vincularCarpeta)}>Seleccionar carpeta</BotonS>}
            {estado === 'reconectar' && <BotonS onClick={() => ejecutar(reconectarEscritura)}>Reconectar carpeta</BotonS>}
            {(estado === 'listo' || estado === 'error') && <BotonS onClick={() => ejecutar(publicarAhora)}>Publicar ahora</BotonS>}
            {carpeta && estado !== 'sin-carpeta' && <BotonS onClick={() => ejecutar(desvincularCarpeta)}>Desvincular</BotonS>}
          </div>

          <p className="widget-carpeta-local-nota">
            Elige una carpeta compartida (por ejemplo, de OneDrive) y compártela con los lectores con permiso de solo ver.
            Cada cambio se publica solo unos segundos después. Se publica lo que ve un lector: sin el contenido de los puntos
            confidenciales y solo los puntos de las sesiones con la lista cerrada o celebradas.
          </p>
        </>
      )}
    </div>
  );
}
