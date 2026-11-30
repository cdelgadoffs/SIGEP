# Requerimientos: SISEG

**Sistema:** SIGEP (Sistema de Gestión de Sesiones del Pleno)

SIGEP requiere que sus usuarios inicien sesión con su cuenta institucional de SISEG. Es de uso interno (intranet), con un front en React y un API propio en .NET 10, en Windows Server 2025 con IIS.

## 1. Uso de SISEG

- SISEG **solo autentica**: SIGEP obtiene el expediente del usuario y resuelve el rol en su propia base de datos.
- SIGEP no crea cuentas ni guarda contraseñas.
- El API valida el token de SISEG en cada petición, con el paquete institucional `CJF.SISEG.JWT.NetCore`.

## 2. Qué se solicita

| Solicitud | Detalle |
|---|---|
| Alta del sistema SIGEP | `CveSistema` y `CveModulo` propios para desarrollo, QA y producción. Los valores de la plantilla (372 y 1073) no se usarán: en el ambiente de pruebas, el módulo 1073 devuelve menús de otro sistema. |
| Direcciones por ambiente | Inicio de sesión, renovación y validación del token, **con HTTPS** en todos los casos. |
| CORS | Permitir el origen del front de SIGEP en cada ambiente. |
| Cuentas de prueba | Al menos dos, con su expediente y sin datos reales. |
| Red | Comunicación del servidor de SIGEP con el servicio de validación, y del equipo de compilación con el repositorio de paquetes institucional. |

## 3. Preguntas para TI

1. ¿Basta una cuenta válida para autenticar en SIGEP, o SISEG exige además un rol asignado al sistema? Si lo exige, se solicita un único rol básico.
2. ¿El servicio comprueba que `cve-rol` y `cvearea` correspondan al usuario? SIGEP no los usará para otorgar permisos.
3. ¿Cuál es la especificación del token: emisor, algoritmo, vigencia, datos que contiene y cómo se valida?
4. ¿Cuáles son los tiempos oficiales de renovación e inactividad? La plantilla usa 90 y 30 minutos.
5. ¿Qué ocurre con un token vigente cuando la cuenta se da de baja o se cierra sesión?
6. ¿El paquete tiene soporte oficial en .NET 10, o hay una versión prevista?
7. ¿Es obligatorio registrar la actividad en la bitácora institucional?
8. El inicio de sesión de la plantilla envía un `Captcha` (Google reCAPTCHA). ¿Es obligatorio en algún ambiente? SIGEP lo envía vacío; si se exige, se requiere la clave del sitio y salida a internet.
9. La consulta `sistema/controles/{módulo}` responde sin autenticación en el ambiente de pruebas. ¿Es intencional?

## 4. Verificación realizada

| Prueba (proyecto aislado en .NET 10, paquete 8.4.11) | Resultado |
|---|---|
| Compilación | Correcta |
| Arranque junto al validador de tokens JWT de ASP.NET Core | Correcto |
| Petición sin token y con token inválido | Rechazadas (401) |
| Servicio de validación sin respuesta | El paquete lanza un error y el API no concede acceso |
| Token real de SISEG | **Pendiente**: requiere cuenta de prueba |
