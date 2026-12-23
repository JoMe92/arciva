import ReactDOM from 'react-dom/client'
import '../index.css'
import { primeTheme, ThemeProvider } from '../shared/theme'
import Gallery from './Gallery'

primeTheme()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <Gallery />
  </ThemeProvider>
)
