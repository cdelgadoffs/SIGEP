import { useState } from 'react';
import BotonS from '../base/BotonS.jsx';
import { usePublicacion } from '../../context/PublicacionContext.jsx';
import '../../styles/widgets/AvisoPublicacion.css';

function hora(iso) {
  return new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

export default function AvisoPublicacion() {
  const { lectura, aplicarActualizacion } = usePublicacion();
  const [aplicando, setAplicando] = useState(false);
  if (!lectura.disponible || lectura.estado !== 'listo') return null;

  async function aplicar() {
    setAplicando(true);
    try {
      await aplicarActualizacion();
    } finally {
      setAplicando(false);
    }
  }

  return (
    <div className="widget-aviso-publicacion" role="status">
      <i className="ri-refresh-line" aria-hidden="true" />
      <div className="widget-aviso-publicacion-texto">
        <strong>Hay una actualización</strong>
        <span>Publicada a las {hora(lectura.disponible.publicadoEn)}</span>
        {lectura.error && <span className="widget-aviso-publicacion-error">{lectura.error}</span>}
      </div>
      <BotonS variant="claro" onClick={aplicar} disabled={aplicando}>{aplicando ? 'Actualizando…' : 'Actualizar'}</BotonS>
    </div>
  );
}
