import { Fragment } from 'react';
import LoginGate from './LoginGate.jsx';
import BloqueadoGate from './BloqueadoGate.jsx';
import AdministracionTI from './AdministracionTI.jsx';
import AvisoInactividad from '../components/widgets/AvisoInactividad.jsx';
import { UsuariosProvider } from '../context/UsuariosContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import '../styles/pages/Gates.css';

export default function AccesoGate({ children }) {
  const { cargando, usuario, rol } = useAuth();

  if (cargando || !usuario) return <LoginGate />;
  if (!rol) return <BloqueadoGate />;
  const contenido = rol === 'administrador-ti'
    ? <UsuariosProvider><AdministracionTI /></UsuariosProvider>
    : children;
  return (
    <>
      <Fragment key={usuario.id}>{contenido}</Fragment>
      <AvisoInactividad />
    </>
  );
}
