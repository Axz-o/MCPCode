import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/wght.css'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('MCP Code root element is missing')

// The previous production Chat remains available for its working AI and MCP controls.
const entry = new URLSearchParams(window.location.search).has('classic')
  ? import('./ChatApp.tsx')
  : import('./aurora/AuroraApp.tsx')

void entry.then(({ default: App }) => {
  createRoot(root).render(<StrictMode><App /></StrictMode>)
})
