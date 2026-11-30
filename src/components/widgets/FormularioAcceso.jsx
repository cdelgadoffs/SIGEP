import { useState } from 'react';
import CampoTexto from '../base/CampoTexto.jsx';
import BotonS from '../base/BotonS.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import '../../styles/widgets/FormularioAcceso.css';

export default function FormularioAcceso() {
  const { cargando, iniciarSesionSiseg, iniciarSesionEntra } = useAuth();
  const [cuenta, setCuenta] = useState('');
  const [clave, setClave] = useState('');
  const [enviando, setEnviando] = useState(null);
  const ocupado = cargando || enviando !== null;
  const incompleto = !cuenta.trim() || !clave;

  async function entrar(acceso, iniciar) {
    setEnviando(acceso);
    try {
      await iniciar();
    } finally {
      setEnviando(null);
      setClave('');
    }
  }

  function entrarConSiseg() {
    if (ocupado || incompleto) return;
    entrar('siseg', () => iniciarSesionSiseg(cuenta, clave));
  }

  return (
    <div className="widget-formulario-acceso">
      <label className="widget-formulario-acceso-campo">
        <span>Usuario</span>
        <CampoTexto variant="claro" value={cuenta} onChange={setCuenta} onEnter={entrarConSiseg} disabled={ocupado} autoComplete="username" ariaLabel="Usuario" />
      </label>
      <label className="widget-formulario-acceso-campo">
        <span>Contraseña</span>
        <CampoTexto variant="claro" type="password" value={clave} onChange={setClave} onEnter={entrarConSiseg} disabled={ocupado} autoComplete="current-password" ariaLabel="Contraseña" />
      </label>
      <div className="widget-formulario-acceso-entrar">
        <BotonS variant="claro" onClick={entrarConSiseg} disabled={ocupado || incompleto}>
          {enviando === 'siseg' ? 'Verificando…' : 'Iniciar sesión'}
        </BotonS>
      </div>
      <button
        type="button"
        className="widget-formulario-acceso-ti"
        disabled={ocupado}
        onClick={() => entrar('entra', iniciarSesionEntra)}
      >
        {enviando === 'entra' ? 'Verificando…' : 'Administración TI'}
      </button>
    </div>
  );
}
