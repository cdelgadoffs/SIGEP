import { useState } from 'react';
import BotonS from '../../base/BotonS.jsx';
import FormularioUsuario from '../FormularioUsuario.jsx';
import ListaUsuarios from '../ListaUsuarios.jsx';
import BitacoraAccesos from '../BitacoraAccesos.jsx';
import { useUI } from '../../../context/UIContext.jsx';
import '../../../styles/widgets/panelcontrol/Usuarios.css';

export default function Usuarios() {
  const { setPanelControlActivo } = useUI();
  const [enEdicion, setEnEdicion] = useState(null);

  return (
    <div className="widget-usuarios">
      <div className="widget-usuarios-volver">
        <BotonS onClick={() => setPanelControlActivo(null)}>Volver</BotonS>
      </div>
      <FormularioUsuario key={enEdicion?.id ?? 'nuevo'} usuario={enEdicion} onTerminar={() => setEnEdicion(null)} />
      <ListaUsuarios onEditar={setEnEdicion} />
      <BitacoraAccesos />
    </div>
  );
}
