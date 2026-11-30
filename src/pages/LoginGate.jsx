import { useState } from 'react';
import FormularioAcceso from '../components/widgets/FormularioAcceso.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import logoSigep from '../assets/SIGEP.jpg';
import '../styles/pages/Gates.css';

export default function LoginGate() {
  const { cargando, error } = useAuth();
  const [fechaHoy] = useState(() => {
    const opciones = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
    return new Date().toLocaleDateString('es-ES', opciones);
  });

  return (
    <div className="lg-gate">
      <div className="lg-panel-oscuro">
        <div className="lg-ledger" aria-hidden="true">
          <span>I.</span><span>II.</span><span>III.</span>
        </div>
        <div className="lg-oscuro-contenido">
          <img
            src="https://raw.githubusercontent.com/cdelgadoffs/CGD/535876195bedc1b602f98438ee3a42ff11cbb817/logo.png"
            alt="Logo institucional"
            className="lg-logo"
          />
          <div className="lg-eyebrow">OAJ · SIGEP</div>
          <h1 className="lg-titulo">
            Sistema de Gestión<br />del Pleno
          </h1>
          <p className="lg-descripcion">
            Órgano de Administración Judicial<br />
            Poder Judicial de la Federación
          </p>
          <div className="lg-fecha">{fechaHoy}</div>
        </div>
      </div>

      <div className="lg-panel-claro">
        <div className="lg-box">
          <img src={logoSigep} alt="SIGEP" className="lg-logo-sigep" />
          <div className="lg-box-eyebrow">Acceso institucional</div>
          <h2 className="lg-box-titulo">Inicia sesión</h2>
          <p className="lg-box-sub">Usa tu cuenta institucional de SISEG.</p>

          <FormularioAcceso />

          {error && <p className="lg-error">{error}</p>}
          {cargando && (
            <div className="lg-loading">
              <span className="lg-spinner" aria-hidden="true"></span> Verificando sesión...
            </div>
          )}

          <div className="lg-box-footer">Órgano de Administración Judicial</div>
        </div>
      </div>
    </div>
  );
}
