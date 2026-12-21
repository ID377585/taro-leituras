import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './auth/AuthContext'
import { AmbientAudioProvider } from './audio/AmbientAudioProvider'
import './theme.css'

import {retainCampaign} from './marketing/attribution'
retainCampaign(window.location.search)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <AmbientAudioProvider>
          <App />
        </AmbientAudioProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
