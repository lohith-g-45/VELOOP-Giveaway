import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import 'bootstrap/dist/css/bootstrap.min.css'
import './styles/tokens.css'
import './styles/global.css'
import App from './App.jsx'
import GiveawayInitialLoader from './components/GiveawayInitialLoader.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <GiveawayInitialLoader>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </GiveawayInitialLoader>
  </StrictMode>,
)
