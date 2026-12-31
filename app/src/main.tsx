import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { backend, detectBackend } from './lib/api'
import { restoreRemoteSession } from './lib/auth'
import { enterRemoteMode } from './lib/db'
import { startAgendaRefresh } from './lib/sync'

async function start() {
  // Served by the PostgreSQL server? Then keep data there; otherwise use browser storage.
  if (await detectBackend()) {
    enterRemoteMode()
    await restoreRemoteSession()
    if (backend.google) startAgendaRefresh()
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

start()
