import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/wght.css'
import './index.css'
import App from './ChatApp.tsx'

const root = document.getElementById('root')
if (!root) throw new Error('MCP Code root element is missing')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
