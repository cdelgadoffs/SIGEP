import { useState } from 'react';
import BotonS from '../../base/BotonS.jsx';
import Modal from '../../base/Modal.jsx';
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
  const {
    PUBLICACION_DISPONIBLE, escritura, vincularCarpeta, reconectarEscritura, desvincularCarpeta, publicarAhora,
    restauracion, elegirRestauracion, restaurarDesde,
  } = usePublicacion();
  const [error, setError] = useState('');
  const [porRestaurar, setPorRestaurar] = useState(null);
  const [restaurando, setRestaurando] = useState(false);
  const [errorRestaurar, setErrorRestaurar] = useState('');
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

  async function restaurar() {
    setRestaurando(true);
    setErrorRestaurar('');
    try {
      await restaurarDesde(porRestaurar.carpeta);
      setPorRestaurar(null);
    } catch (e) {
      setErrorRestaurar(e?.message || 'No se pudo restaurar desde la carpeta.');
    } finally {
      setRestaurando(false);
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

          {estado === 'sin-carpeta' && (
            <div className="widget-carpeta-local-bloque">
              <span className="widget-carpeta-local-titulo">Restaurar desde carpeta</span>
              {restauracion && (
                <div className="widget-carpeta-local-estado ok">
                  Restaurado de la publicación del {hora(restauracion.publicadoEn)}
                  {restauracion.publicadoPor && <strong>{restauracion.publicadoPor}</strong>}
                </div>
              )}
              <div className="widget-carpeta-local-acciones">
                <BotonS onClick={() => ejecutar(async () => setPorRestaurar(await elegirRestauracion()))}>Restaurar desde carpeta</BotonS>
              </div>
              <p className="widget-carpeta-local-nota">
                Solo lee la carpeta: no escribe nada en ella. Reemplaza los datos de este navegador con los publicados. Después
                decide si la vinculas para publicar.
              </p>
            </div>
          )}

        </>
      )}

      <Modal abierto={!!porRestaurar} titulo="Restaurar desde carpeta" onCerrar={() => !restaurando && setPorRestaurar(null)}>
        <div className="widget-carpeta-local-modal">
          <p>
            Se reemplazarán todos los datos de SIGEP en este navegador con la publicación del{' '}
            <strong>{porRestaurar && hora(porRestaurar.indice.publicadoEn)}</strong>
            {porRestaurar?.indice.publicadoPor && <> ({porRestaurar.indice.publicadoPor})</>} de la carpeta{' '}
            <strong>{porRestaurar?.carpeta.name}</strong>. La carpeta no se modifica.
          </p>
          <p>
            No se recuperan, porque la carpeta no los guarda: el contenido de los puntos confidenciales, la papelera y los
            borradores, los avisos de edición, el correo y el acta editada.
          </p>
          {errorRestaurar && <p className="widget-carpeta-local-modal-error">{errorRestaurar}</p>}
          <div className="widget-carpeta-local-modal-acciones">
            <BotonS variant="claro" disabled={restaurando} onClick={() => setPorRestaurar(null)}>Cancelar</BotonS>
            <BotonS variant="claro" disabled={restaurando} onClick={restaurar}>{restaurando ? 'Restaurando…' : 'Restaurar'}</BotonS>
          </div>
        </div>
      </Modal>
    </div>
  );
}
