import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { actions, initStore } from './lib/store'
import { initPartner } from './lib/partner'
import { initSync } from './lib/sync'
import { initTelemetry } from './lib/telemetry'

initTelemetry()

// Sync starts once the saved data is loaded, so it never compares against
// the defaults.
void initStore()
  .then(() => initSync())
  .then(() => {
    actions.restoreTrainingIfHidden()
    initPartner()
  })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Offline support for the installed app (production build only).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => undefined))
}
