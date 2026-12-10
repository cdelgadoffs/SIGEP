import { useState } from 'react';
import BotonS from '../base/BotonS.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { usePublicacion } from '../../context/PublicacionContext.jsx';
import '../../styles/widgets/AvisoPublicacion.css';

function hora(iso) {
  return new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

export default function AvisoPublicacion() {
  const { puedeEscribir } = useAuth();
  const { escritura, lectura, aplicarActualizacion, reconectarEscritura } = usePublicacion();
  const [trabajando, setTrabajando] = useState(false);
  const reconectar = puedeEscribir && escritura.estado === 'reconectar';
  const actualizar = !puedeEscribir && lectura.disponible && lectura.estado === 'listo';
  if (!reconectar && !actualizar) return null;

  async function ejecutar(accion) {
    setTrabajando(true);
    try {
      await accion();
    } catch {
      return;
    } finally {
      setTrabajando(false);
    }
  }

  if (reconectar) {
    return (
      <div className="widget-aviso-publicacion" role="status">
        <i className="ri-folder-warning-line" aria-hidden="true" />
        <div className="widget-aviso-publicacion-texto">
          <strong>No se está publicando en la carpeta</strong>
          <span>El navegador pide permiso otra vez para «{escritura.carpeta?.name}».</span>
        </div>
        <BotonS variant="claro" onClick={() => ejecutar(reconectarEscritura)} disabled={trabajando}>
          {trabajando ? 'Publicando…' : 'Reconectar'}
        </BotonS>
      </div>
    );
  }

  return (
    <div className="widget-aviso-publicacion" role="status">
      <i className="ri-refresh-line" aria-hidden="true" />
      <div className="widget-aviso-publicacion-texto">
        <strong>Hay una actualización</strong>
        <span>Publicada a las {hora(lectura.disponible.publicadoEn)}</span>
        {lectura.error && <span className="widget-aviso-publicacion-error">{lectura.error}</span>}
      </div>
      <BotonS variant="claro" onClick={() => ejecutar(aplicarActualizacion)} disabled={trabajando}>
        {trabajando ? 'Actualizando…' : 'Actualizar'}
      </BotonS>
    </div>
  );
}
