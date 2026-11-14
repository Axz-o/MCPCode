import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/wght.css'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('MCP Code root element is missing')

const auroraPreview = import.meta.env.DEV && (
  import.meta.env.VITE_AURORA_PREVIEW === '1' || new URLSearchParams(window.location.search).has('aurora')
)
const entry = auroraPreview
  ? import('./aurora/AuroraApp.tsx')
  : import('./ChatApp.tsx')

void entry.then(({ default: App }) => {
  createRoot(root).render(<StrictMode><App /></StrictMode>)
})
