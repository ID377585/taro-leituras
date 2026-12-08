import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Profile } from '../types'

interface AuthState {
  session: Session | null
  profile: Profile | null
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState>({ session: null, profile: null, loading: true, signOut: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      if (!s) { setProfile(null); setLoading(false) }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session?.user) return
    let alive = true
    let request = 0
    const userId = session.user.id
    const refresh = async () => {
      const current = ++request
      try {
        const {data,error} = await supabase.from('profiles').select('*').eq('id',userId).single()
        if (!alive || current !== request) return
        setProfile(error ? null : (data as Profile) ?? null)
      } catch {
        if (alive && current === request) setProfile(null)
      } finally {
        if (alive && current === request) setLoading(false)
      }
    }
    setLoading(true)
    void refresh()
    const onVisible = () => { if(document.visibilityState==='visible') void refresh() }
    const timer = window.setInterval(onVisible,60000)
    document.addEventListener('visibilitychange',onVisible)
    return () => { alive=false; window.clearInterval(timer); document.removeEventListener('visibilitychange',onVisible) }
  }, [session?.user?.id])

  const signOut = async () => { await supabase.auth.signOut() }

  return (
    <AuthContext.Provider value={{ session, profile: profile?.id===session?.user.id ? profile : null, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
