import Skeleton from './components/Skeleton.jsx';
import AvisoEdicionCorreo from './components/widgets/AvisoEdicionCorreo.jsx';
import AtenuadorPantalla from './components/widgets/AtenuadorPantalla.jsx';
import AvisoPublicacion from './components/widgets/AvisoPublicacion.jsx';
import Inicio from './pages/Inicio.jsx';
import ProyectoOrdenDia from './pages/ProyectoOrdenDia.jsx';
import Sesion from './pages/Sesion.jsx';
import Historial from './pages/Historial.jsx';
import { useUI } from './context/UIContext.jsx';

const PAGES = {
  inicio: Inicio,
  proyecto: ProyectoOrdenDia,
  sesion: Sesion,
  historial: Historial,
};

function App() {
  const { vistaActual } = useUI();
  const Page = PAGES[vistaActual];

  return (
    <>
      <Skeleton>
        {Page && <Page />}
      </Skeleton>
      <AvisoEdicionCorreo />
      <AvisoPublicacion />
      <AtenuadorPantalla />
    </>
  );
}

export default App;
