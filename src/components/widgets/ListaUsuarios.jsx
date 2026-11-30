import { useEffect, useState } from 'react';
import CardS from '../base/CardS.jsx';
import CampoTexto from '../base/CampoTexto.jsx';
import BotonIcono from '../base/BotonIcono.jsx';
import BadgeDinamico from '../base/BadgeDinamico.jsx';
import BotonS from '../base/BotonS.jsx';
import Modal from '../base/Modal.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useUsuarios } from '../../context/UsuariosContext.jsx';
import { ETIQUETAS_ROL } from '../../utils/roles.js';
import { normalizarTexto } from '../../utils/puntos.js';
import '../../styles/widgets/ListaUsuarios.css';

export default function ListaUsuarios({ onEditar, variant = 'oscuro' }) {
  const { usuario: propio } = useAuth();
  const { USUARIOS, cargando, error: errorCarga, refrescarUsuarios, editarUsuario } = useUsuarios();
  const [busqueda, setBusqueda] = useState('');
  const [aCambiar, setACambiar] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    refrescarUsuarios();
  }, [refrescarUsuarios]);

  function cancelar() {
    setACambiar(null);
    setError(null);
  }

  async function confirmar() {
    setError(null);
    try {
      await editarUsuario(aCambiar.id, aCambiar.version, { activo: !aCambiar.activo });
      setACambiar(null);
    } catch (e) {
      setError(e.mensaje || 'No se pudo aplicar el cambio.');
    }
  }

  const termino = normalizarTexto(busqueda.trim());
  const visibles = USUARIOS.filter((u) => normalizarTexto(`${u.nombre} ${u.expediente} ${u.correo ?? ''}`).includes(termino));
  const accion = aCambiar?.activo ? 'Desactivar' : 'Reactivar';

  return (
    <div className={'widget-lista-usuarios widget-lista-usuarios-' + variant}>
      <div className="widget-lista-usuarios-titulo">Usuarios ({USUARIOS.length})</div>
      <CampoTexto variant={variant} value={busqueda} onChange={setBusqueda} placeholder="Buscar por nombre, expediente o correo" ariaLabel="Buscar usuario" />
      {errorCarga && <div className="widget-lista-usuarios-error">No se pudo cargar la información: {errorCarga.mensaje}</div>}
      {!errorCarga && visibles.length === 0 && (
        <div className="widget-lista-usuarios-vacio">
          {cargando ? 'Cargando…' : USUARIOS.length === 0 ? 'No hay usuarios registrados' : 'Sin coincidencias'}
        </div>
      )}
      {visibles.map((u) => (
        <div key={u.id} className={u.activo ? undefined : 'widget-lista-usuarios-inactivo'}>
          <CardS
            titulo={u.nombre}
            subtitulo={`Expediente ${u.expediente}${u.correo ? ` · ${u.correo}` : ''}`}
            acciones={(
              <>
                <BotonIcono icono="ri-edit-line" ariaLabel={`Editar a ${u.nombre}`} onClick={() => onEditar(u)} />
                {u.id !== propio.id && (
                  <BotonIcono
                    icono={u.activo ? 'ri-user-unfollow-line' : 'ri-user-follow-line'}
                    ariaLabel={`${u.activo ? 'Desactivar' : 'Reactivar'} a ${u.nombre}`}
                    onClick={() => setACambiar(u)}
                  />
                )}
              </>
            )}
          >
            <div className="widget-lista-usuarios-badges">
              <BadgeDinamico texto={ETIQUETAS_ROL[u.rol] ?? u.rol} tono={u.rol === 'administrador' ? 'azul' : 'gris'} />
              {!u.activo && <BadgeDinamico texto="Inactivo" tono="rojo" />}
            </div>
          </CardS>
        </div>
      ))}
      <Modal abierto={!!aCambiar} titulo={`${accion} usuario`} onCerrar={cancelar}>
        <p className="widget-lista-usuarios-mensaje">
          {aCambiar?.activo
            ? `${aCambiar.nombre} perderá el acceso a SIGEP de inmediato. ¿Continuar?`
            : `${aCambiar?.nombre} recuperará el acceso a SIGEP. ¿Continuar?`}
        </p>
        {error && <div className="widget-lista-usuarios-error-modal">{error}</div>}
        <div className="widget-lista-usuarios-modal-acciones">
          <BotonS variant="claro" onClick={cancelar}>Cancelar</BotonS>
          <BotonS variant="claro" onClick={confirmar}>{accion}</BotonS>
        </div>
      </Modal>
    </div>
  );
}
