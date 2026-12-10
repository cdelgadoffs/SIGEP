import { Fragment } from 'react';
import LoginGate from './LoginGate.jsx';
import BloqueadoGate from './BloqueadoGate.jsx';
import AdministracionTI from './AdministracionTI.jsx';
import AvisoInactividad from '../components/widgets/AvisoInactividad.jsx';
import { UsuariosProvider } from '../context/UsuariosContext.jsx';
import PublicacionGate from './PublicacionGate.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { usePublicacion } from '../context/PublicacionContext.jsx';
import '../styles/pages/Gates.css';

export default function AccesoGate({ children }) {
  const { cargando, usuario, rol } = useAuth();
  const publicacion = usePublicacion();
  const PUBLICACION_DISPONIBLE = publicacion?.PUBLICACION_DISPONIBLE ?? false;
  const lectura = publicacion?.lectura;

  if (cargando || !usuario) return <LoginGate />;
  if (!rol) return <BloqueadoGate />;
  const leeCarpeta = PUBLICACION_DISPONIBLE && rol === 'lector';
  if (leeCarpeta && lectura.estado === 'cargando') return null;
  if (leeCarpeta && (lectura.estado !== 'listo' || !lectura.cargada)) return <PublicacionGate />;
  const clave = leeCarpeta ? `${usuario.id}:${lectura.cargada.id}` : `${usuario.id}:${publicacion?.restauracion?.id ?? ''}`;
  const contenido = rol === 'administrador-ti'
    ? <UsuariosProvider><AdministracionTI /></UsuariosProvider>
    : children;
  return (
    <>
      <Fragment key={clave}>{contenido}</Fragment>
      <AvisoInactividad />
    </>
  );
}
