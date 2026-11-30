# Requerimientos: Microsoft Entra ID

**Sistema:** SIGEP (Sistema de Gestión de Sesiones del Pleno)

Aplicación web para preparar, conducir y documentar las sesiones del Pleno: orden del día, calendario, quórum, votaciones, actas, resguardo de documentos y avisos por correo.

**Componentes:**

- **Front:** SPA en React con MSAL (`@azure/msal-browser`).
- **API y base de datos:** propios, en la infraestructura que se solicita. Persisten la información de forma centralizada y aplican los permisos.

---

## 1. Alcance

- Entra ID se usa **únicamente para el acceso de la administración de TI de SIGEP** (`administrador-ti`). El resto de los usuarios entra con SISEG (ver `REQUERIMIENTOS_SISEG.md`).
- El acceso se restringe al **tenant institucional** (single-tenant).
- El front usa MSAL solo para iniciar sesión; no llama a Microsoft Graph.
- Los roles no se definen en Entra ID: **ya no se requieren App Roles**. Las cuentas autorizadas se registran por su identificador (`oid`) en la configuración del servidor.
- Es un acceso temporal, hasta el retiro de los servicios de Microsoft. Antes de esa fecha, las mismas personas entrarán con su expediente de SISEG.

### Scopes del front

- `openid`, `profile`, `email`
- Scope propio del API: `api://<client id>/acceso`

### Validación en el API

Firma, tenant (emisor), audiencia (`aud`), scope (`scp`) y que el `oid` esté autorizado en la configuración.

---

## 2. Registro de aplicaciones

| Componente | Configuración |
|---|---|
| SPA (front) | Plataforma "Aplicación de página única". Redirect URIs institucionales de desarrollo y producción, con HTTPS en producción. |
| API (back) | Application ID URI `api://<client id>`, scope `acceso` y tokens de acceso v2. |

---

## 3. Datos que se requieren de TI

| Dato | Detalle |
|---|---|
| Identificadores | Application (client) ID y Directory (tenant) ID. |
| Redirect URIs | Dominios institucionales de producción y pruebas del front. |
| Consentimiento de administrador | Para los permisos delegados `openid`, `profile`, `email` y el scope `acceso`. Sin él aparece "Se necesita la aprobación del administrador". |
| Cuentas autorizadas | `oid` de las personas con `administrador-ti` (dos como mínimo en producción). Se recomienda asignarles la aplicación y activar "asignación requerida". |

---

## 4. Microsoft Graph

No se solicita. El envío real de correo y el resguardo de archivos se definirán por separado, considerando el retiro de Microsoft.

---

## 5. Estado actual

El inicio de sesión funciona con un registro de prueba (`SIGEP`) en el tenant institucional, con el diseño anterior (roles tomados de App Roles). El cambio descrito aquí está por implementar.
