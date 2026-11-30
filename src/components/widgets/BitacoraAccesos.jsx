import { useUsuarios } from '../../context/UsuariosContext.jsx';
import { ETIQUETAS_ROL } from '../../utils/roles.js';
import '../../styles/widgets/BitacoraAccesos.css';

const ACCIONES = {
  registrado: 'Registrado',
  editado: 'Datos editados',
  'rol-cambiado': 'Cambio de rol',
  desactivado: 'Desactivado',
  reactivado: 'Reactivado',
};
const CAMPOS = { nombre: 'Nombre', correo: 'Correo', rol: 'Rol' };

function fechaHora(iso) {
  return new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function valor(campo, v) {
  if (!v) return 'sin dato';
  return campo === 'rol' ? ETIQUETAS_ROL[v] ?? v : v;
}

function detallesDe({ antes, despues }) {
  return Object.keys(CAMPOS)
    .filter((c) => despues && c in despues && (antes || despues[c]))
    .map((c) => `${CAMPOS[c]}: ${antes ? `${valor(c, antes[c])} → ` : ''}${valor(c, despues[c])}`);
}

export default function BitacoraAccesos({ variant = 'oscuro' }) {
  const { BITACORA_ACCESOS, cargando, error } = useUsuarios();
  return (
    <div className={'widget-bitacora-accesos widget-bitacora-accesos-' + variant}>
      <div className="widget-bitacora-accesos-titulo">Bitácora de accesos</div>
      {!error && BITACORA_ACCESOS.length === 0 && (
        <div className="widget-bitacora-accesos-vacio">{cargando ? 'Cargando…' : 'Sin movimientos registrados'}</div>
      )}
      {error && <div className="widget-bitacora-accesos-vacio">No se pudo cargar la bitácora.</div>}
      {!error && BITACORA_ACCESOS.map((e) => (
        <div key={e.id} className="widget-bitacora-accesos-evento">
          <div className="widget-bitacora-accesos-accion">{ACCIONES[e.accion] ?? e.accion}</div>
          <div>{e.usuarioNombre} · Expediente {e.expediente}</div>
          {detallesDe(e).map((d) => <div key={d} className="widget-bitacora-accesos-detalle">{d}</div>)}
          <div className="widget-bitacora-accesos-autor">{e.autorNombre} · {fechaHora(e.fecha)}</div>
        </div>
      ))}
    </div>
  );
}
