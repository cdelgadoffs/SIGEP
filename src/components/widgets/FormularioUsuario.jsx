import { useState } from 'react';
import CampoTexto from '../base/CampoTexto.jsx';
import ListaExpandible from '../base/ListaExpandible.jsx';
import BotonS from '../base/BotonS.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useUsuarios } from '../../context/UsuariosContext.jsx';
import { ETIQUETAS_ROL } from '../../utils/roles.js';
import '../../styles/widgets/FormularioUsuario.css';

const ROLES = ['lector', 'administrador'];

export default function FormularioUsuario({ usuario, onTerminar, variant = 'oscuro' }) {
  const { usuario: propio } = useAuth();
  const { registrarUsuario, editarUsuario } = useUsuarios();
  const editando = !!usuario;
  const esPropio = editando && usuario.id === propio.id;
  const [expediente, setExpediente] = useState(usuario ? String(usuario.expediente) : '');
  const [nombre, setNombre] = useState(usuario?.nombre ?? '');
  const [correo, setCorreo] = useState(usuario?.correo ?? '');
  const [rol, setRol] = useState(usuario?.rol ?? 'lector');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  async function guardar() {
    if (enviando) return;
    if (!editando && !/^\d{1,9}$/.test(expediente.trim())) {
      setError('El expediente debe ser un número.');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      if (editando) await editarUsuario(usuario.id, usuario.version, { nombre, correo, rol });
      else {
        await registrarUsuario({ expediente: Number(expediente), nombre, correo, rol });
        setExpediente('');
        setNombre('');
        setCorreo('');
        setRol('lector');
      }
      onTerminar();
    } catch (e) {
      setError(e.mensaje || 'No se pudo guardar al usuario.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className={'widget-formulario-usuario widget-formulario-usuario-' + variant}>
      <div className="widget-formulario-usuario-titulo">{editando ? 'Editar usuario' : 'Registrar usuario'}</div>
      <div className="widget-formulario-usuario-campo">
        <span>Expediente</span>
        <CampoTexto variant={variant} value={expediente} onChange={setExpediente} onEnter={guardar} disabled={editando} placeholder="Número de expediente" ariaLabel="Expediente" />
      </div>
      <div className="widget-formulario-usuario-campo">
        <span>Nombre completo</span>
        <CampoTexto variant={variant} value={nombre} onChange={setNombre} onEnter={guardar} placeholder="Nombre completo" ariaLabel="Nombre completo" />
      </div>
      <div className="widget-formulario-usuario-campo">
        <span>Correo (opcional)</span>
        <CampoTexto variant={variant} type="email" value={correo} onChange={setCorreo} onEnter={guardar} placeholder="correo@ejemplo.com" ariaLabel="Correo" />
      </div>
      <div className="widget-formulario-usuario-campo">
        <span>Rol</span>
        {esPropio ? (
          <div className="widget-formulario-usuario-aviso">{ETIQUETAS_ROL[rol]} (no puedes cambiar tu propio rol)</div>
        ) : (
          <div className="widget-formulario-usuario-selector">
            <ListaExpandible
              valorActual={rol}
              etiquetaActual={ETIQUETAS_ROL[rol]}
              opciones={ROLES.map((r) => ({ id: r, label: ETIQUETAS_ROL[r] }))}
              onSeleccionar={setRol}
            />
          </div>
        )}
      </div>
      {error && <div className="widget-formulario-usuario-error">{error}</div>}
      <div className="widget-formulario-usuario-acciones">
        <BotonS variant={variant} onClick={guardar} disabled={enviando}>{editando ? 'Guardar cambios' : 'Registrar'}</BotonS>
        {editando && <BotonS variant={variant} onClick={onTerminar}>Cancelar</BotonS>}
      </div>
    </div>
  );
}
