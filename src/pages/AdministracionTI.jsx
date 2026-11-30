import { useState } from 'react';
import BotonS from '../components/base/BotonS.jsx';
import Scrollbar from '../components/base/Scrollbar.jsx';
import FormularioUsuario from '../components/widgets/FormularioUsuario.jsx';
import ListaUsuarios from '../components/widgets/ListaUsuarios.jsx';
import BitacoraAccesos from '../components/widgets/BitacoraAccesos.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import '../styles/pages/AdministracionTI.css';

export default function AdministracionTI() {
  const { usuario, cerrarSesion } = useAuth();
  const [enEdicion, setEnEdicion] = useState(null);

  return (
    <div className="page-administracion-ti">
      <header className="page-administracion-ti-barra">
        <h1>SIGEP · Administración TI</h1>
        <div className="page-administracion-ti-cuenta">
          <span>{usuario.nombre}</span>
          <BotonS onClick={cerrarSesion}>Salir</BotonS>
        </div>
      </header>
      <main className="page-administracion-ti-cuerpo">
        <section>
          <Scrollbar>
            <FormularioUsuario variant="claro" key={enEdicion?.id ?? 'nuevo'} usuario={enEdicion} onTerminar={() => setEnEdicion(null)} />
          </Scrollbar>
        </section>
        <section>
          <Scrollbar><ListaUsuarios variant="claro" onEditar={setEnEdicion} /></Scrollbar>
        </section>
        <section>
          <Scrollbar><BitacoraAccesos variant="claro" /></Scrollbar>
        </section>
      </main>
    </div>
  );
}
