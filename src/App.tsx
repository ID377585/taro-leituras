import { lazy, ReactNode, Suspense, useLayoutEffect } from 'react'
import { Routes, Route, Navigate, useLocation, useNavigationType } from 'react-router-dom'
import { useAuth } from './auth/AuthContext'
import Layout from './components/Layout'
import { RouteErrorBoundary } from './components/RouteErrorBoundary'
import './styles/platform-internal.css'

const LoginPage = lazy(() => import('./pages/LoginPage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const NewReadingPage = lazy(() => import('./pages/NewReadingPage'))
const HostRoomPage = lazy(() => import('./pages/HostRoomPage'))
const GuestRoomPage = lazy(() => import('./pages/GuestRoomPage'))
const HistoryPage = lazy(() => import('./pages/HistoryPage'))
const SessionDetailPage = lazy(() => import('./pages/SessionDetailPage'))
const ScriptLibraryAdminPage = lazy(() => import('./pages/ScriptLibraryAdminPage'))
const CardsAdminPage = lazy(() => import('./pages/CardsAdminPage'))
const ClientsPage = lazy(() => import('./pages/ClientsPage'))
const PlansPage = lazy(() => import('./pages/PlansPage'))
const TrainCardsPage = lazy(() => import('./pages/TrainCardsPage'))
const SchedulePage = lazy(() => import('./pages/SchedulePage'))
const ReadingTypesAdminPage = lazy(() => import('./pages/ReadingTypesAdminPage'))
const SecurityAdminPage = lazy(() => import('./pages/SecurityAdminPage'))
const UsersAdminPage = lazy(() => import('./pages/UsersAdminPage'))
const NfcAdminPage = lazy(() => import('./pages/NfcAdminPage'))
const KitsAdminPage = lazy(() => import('./pages/KitsAdminPage'))
const AccountSettingsPage = lazy(() => import('./pages/AccountSettingsPage'))
const PublicLandingPage = lazy(() => import('./pages/PublicLandingPage'))
const BookingPage = lazy(() => import('./pages/BookingPage'))
const ClientPortalPage = lazy(() => import('./pages/ClientPortalPage'))
const ConsultationsAdminPage = lazy(() => import('./pages/ConsultationsAdminPage'))

function LoadingScreen() {
  return <div className="route-loading" role="status" aria-live="polite"><span className="route-loading-symbol" aria-hidden="true">✦</span><strong>Tarô Leituras</strong><span>Carregando página…</span></div>
}

function Protected({ children }: { children: ReactNode }) {
  const { session, profile, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <LoadingScreen />
  if (!session) return <Navigate to="/login" state={{ from: loc.pathname }} replace />
  if (profile?.role === 'client') return <Navigate to="/consulente" replace />
  if (!profile || !profile.active) return <div className="card" role="alert">Acesso profissional não autorizado.</div>
  return <>{children}</>
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { profile, loading } = useAuth()
  if (loading) return <LoadingScreen />
  if (profile?.role !== 'admin') return <Navigate to="/painel" replace />
  return <>{children}</>
}

// Anchors can be requested before a lazy public page finishes mounting.
function RouteAnchor(){
  const {pathname,hash}=useLocation()
  useLayoutEffect(()=>{
    if(!hash || hash==='#')return
    let id:string
    try{id=decodeURIComponent(hash.slice(1))}catch{return}
    const frame=requestAnimationFrame(()=>{
      document.getElementById(id)?.scrollIntoView({block:'start',behavior:'instant'})
    })
    return ()=>cancelAnimationFrame(frame)
  },[pathname,hash])
  return null
}

export default function App() {
  const {pathname,hash}=useLocation()
  const navigationType=useNavigationType()
  useLayoutEffect(()=>{
    if(navigationType!=='POP' && !hash) window.scrollTo({top:0,left:0,behavior:'instant'})
  },[pathname,hash,navigationType])
  const publicRoute=['/','/inicio','/reservar','/consulente'].includes(pathname.replace(/\/+$/,'')||'/')
  const platformHost=window.location.hostname.toLowerCase().replace(/^www\./,'')!=='tarologofernandez.com'
  return (
    <div className={platformHost && !publicRoute ? 'platform-internal' : undefined}>
    <RouteErrorBoundary routeKey={pathname}>
    <Suspense fallback={<LoadingScreen />}>
      <RouteAnchor/>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<PublicLandingPage />} />
        <Route path="/inicio" element={<PublicLandingPage />} />
        <Route path="/reservar" element={<BookingPage />} />
        <Route path="/consulente" element={<ClientPortalPage />} />
        <Route path="/sala/:sessionId" element={<GuestRoomPage />} />

        <Route path="/leitura/:sessionId" element={<Protected><HostRoomPage /></Protected>} />

        <Route element={<Protected><Layout /></Protected>}>
          <Route path="/painel" element={<DashboardPage />} />
          <Route path="/consultas" element={<ConsultationsAdminPage />} />
          <Route path="/nova-leitura" element={<NewReadingPage />} />
          <Route path="/historico" element={<HistoryPage />} />
          <Route path="/historico/:sessionId" element={<SessionDetailPage />} />
          <Route path="/clientes" element={<ClientsPage />} />
          <Route path="/planos" element={<PlansPage />} />
          <Route path="/agendar" element={<SchedulePage />} />
          <Route path="/cartas" element={<CardsAdminPage />} />
          <Route path="/biblioteca-de-roteiros" element={<AdminOnly><ScriptLibraryAdminPage /></AdminOnly>} />
          <Route path="/treinar-cartas" element={<AdminOnly><TrainCardsPage /></AdminOnly>} />
          <Route path="/tipos-de-leitura" element={<ReadingTypesAdminPage />} />
          <Route path="/seguranca" element={<AdminOnly><SecurityAdminPage /></AdminOnly>} />
          <Route path="/usuarios" element={<AdminOnly><UsersAdminPage /></AdminOnly>} />
          <Route path="/kits" element={<AdminOnly><KitsAdminPage /></AdminOnly>} />
          <Route path="/configuracoes" element={<AccountSettingsPage />} />
          <Route path="/nfc" element={<NfcAdminPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
    </RouteErrorBoundary>
    </div>
  )
}
