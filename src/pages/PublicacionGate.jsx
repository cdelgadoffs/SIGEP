import { useAuth } from '../context/AuthContext.jsx';
import { usePublicacion } from '../context/PublicacionContext.jsx';
import logoSigep from '../assets/SIGEP.jpg';
import '../styles/pages/Gates.css';

export default function PublicacionGate() {
  const { cerrarSesion } = useAuth();
  const { lectura, conectarLectura } = usePublicacion();
  const conectando = lectura.estado === 'conectando';
  const reconectar = lectura.carpeta && lectura.estado !== 'sin-carpeta';

  return (
    <div className="lg-gate lg-gate-simple">
      <div className="lg-panel-claro">
        <div className="lg-box">
          <img src={logoSigep} alt="SIGEP" className="lg-logo-sigep" />
          <div className="lg-box-eyebrow">Consulta</div>
          <h2 className="lg-box-titulo">Conecta la carpeta compartida</h2>
          <p className="lg-box-sub">
            Elige la carpeta de SIGEP que te compartió el administrador (por ejemplo, la de OneDrive sincronizada en tu equipo).
            La información se actualiza sola cuando el administrador publica cambios.
          </p>

          {reconectar && (
            <button className="lg-btn" disabled={conectando} onClick={() => conectarLectura({ elegir: false })}>
              {conectando ? 'Cargando…' : `Abrir "${lectura.carpeta.name}"`}
            </button>
          )}
          <button
            className={reconectar ? 'lg-btn lg-btn-secundario' : 'lg-btn'}
            disabled={conectando}
            onClick={() => conectarLectura({ elegir: true })}
          >
            {conectando && !reconectar ? 'Cargando…' : reconectar ? 'Elegir otra carpeta' : 'Seleccionar carpeta'}
          </button>

          {lectura.error && <p className="lg-error">{lectura.error}</p>}

          <div className="lg-box-footer">
            <button className="lg-enlace" onClick={cerrarSesion}>Salir</button>
          </div>
        </div>
      </div>
    </div>
  );
}
