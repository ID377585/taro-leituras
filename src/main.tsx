import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './auth/AuthContext'
import { AmbientAudioProvider } from './audio/AmbientAudioProvider'
import './theme.css'

import {retainCampaign} from './marketing/attribution'
retainCampaign(window.location.search)
const entry=new URLSearchParams(window.location.search)
const link=entry.get('utm_content')?.match(/^p-([a-f0-9-]{36})-\d{4}-\d{2}-\d{2}$/)
if(link&&entry.get('utm_medium')==='organic_social'){
  const key='taro:visit:'+link[1]
  try{
    if(!sessionStorage.getItem(key)){
      sessionStorage.setItem(key,'1')
      void import('./lib/supabase').then(async ({supabase})=>{
        const {error}=await supabase.rpc('studio_visit',{link_id:link[1],source:entry.get('utm_source')})
        if(error)sessionStorage.removeItem(key)
      }).catch(()=>{})
    }
  }catch{/* no tracking when storage is disabled */}
}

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
