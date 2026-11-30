import BotonS from '../base/BotonS.jsx';
import Modal from '../base/Modal.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import '../../styles/widgets/AvisoInactividad.css';

export default function AvisoInactividad() {
  const { porExpirar, continuarSesion } = useAuth();
  return (
    <Modal abierto={porExpirar} titulo="Tu sesión está por cerrarse" onCerrar={continuarSesion}>
      <p className="widget-aviso-inactividad-mensaje">Por inactividad, la sesión se cerrará en menos de dos minutos.</p>
      <div className="widget-aviso-inactividad-acciones">
        <BotonS variant="claro" onClick={continuarSesion}>Continuar</BotonS>
      </div>
    </Modal>
  );
}
