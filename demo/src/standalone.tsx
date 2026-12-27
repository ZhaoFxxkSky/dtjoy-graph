import { createRoot } from 'react-dom/client'
import 'dtjoy-graph/react/styles.css'
import './app.css'
import Explorer from './Explorer'

createRoot(document.getElementById('root')!).render(<Explorer start={document.body.dataset.start === 'edit' ? 'edit' : 'path'} />)
