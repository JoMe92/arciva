import { createRoot } from 'react-dom/client'
import VisitorPage from './VisitorPage'

const token = decodeURIComponent(window.location.pathname.split('/')[2] ?? '')
createRoot(document.getElementById('root')!).render(<VisitorPage token={token} />)
