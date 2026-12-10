import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import AccesoGate from './pages/AccesoGate.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { PublicacionProvider } from './context/PublicacionContext.jsx'
import { ProyectoProvider } from './context/ProyectoContext.jsx'
import { OrganoProvider } from './context/OrganoContext.jsx'
import { CorreoProvider } from './context/CorreoContext.jsx'
import { UsuariosProvider } from './context/UsuariosContext.jsx'
import { AjustesVisualesProvider } from './context/AjustesVisualesContext.jsx'
import { UIProvider } from './context/UIContext.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <PublicacionProvider>
        <AccesoGate>
          <ProyectoProvider>
            <OrganoProvider>
              <CorreoProvider>
                <UsuariosProvider>
                  <AjustesVisualesProvider>
                    <UIProvider>
                      <App />
                    </UIProvider>
                  </AjustesVisualesProvider>
                </UsuariosProvider>
              </CorreoProvider>
            </OrganoProvider>
          </ProyectoProvider>
        </AccesoGate>
      </PublicacionProvider>
    </AuthProvider>
  </StrictMode>,
)
