const implementacion = import.meta.env.VITE_AUTH_MODE === 'local'
  ? await import('./Auth/LocalAuth.js')
  : await import('./Auth/InstitucionalAuth.js');

export const {
  restaurarSesion,
  iniciarSesionSiseg,
  iniciarSesionEntra,
  cerrarSesion,
  identidadActual,
  obtenerToken,
  observarSesion,
  continuarSesion,
} = implementacion;
