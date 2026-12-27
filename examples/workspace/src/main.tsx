import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Topology from './Topology'

createRoot(document.getElementById('root')!).render(<StrictMode><Topology /></StrictMode>)
