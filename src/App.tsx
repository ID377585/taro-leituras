import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { ReactNode } from 'react'
import { useAuth } from './auth/AuthContext'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import NewReadingPage from './pages/NewReadingPage'
import HostRoomPage from './pages/HostRoomPage'
import GuestRoomPage from './pages/GuestRoomPage'
import HistoryPage from './pages/HistoryPage'
import SessionDetailPage from './pages/SessionDetailPage'
import CardsAdminPage from './pages/CardsAdminPage'
import ClientsPage from './pages/ClientsPage'
import PlansPage from './pages/PlansPage'
import TrainCardsPage from './pages/TrainCardsPage'
import SchedulePage from './pages/SchedulePage'
import ReadingTypesAdminPage from './pages/ReadingTypesAdminPage'
import UsersAdminPage from './pages/UsersAdminPage'
import NfcAdminPage from './pages/NfcAdminPage'
import PublicLandingPage from './pages/PublicLandingPage'
import BookingPage from './pages/BookingPage'
import ClientPortalPage from './pages/ClientPortalPage'
import ConsultationsAdminPage from './pages/ConsultationsAdminPage'

function Protected({ children }: { children: ReactNode }) {
  const { session, profile, loading } = useAuth()
  const loc = useLocation()
  if (loading) {
    return <div className="login-wrap"><div className="muted">Carregando…</div></div>
  }
  if (!session) return <Navigate to="/login" state={{ from: loc.pathname }} replace />
  if (profile?.role === 'client') return <Navigate to="/consulente" replace />
  if (!profile || !profile.active) return <div className="card" role="alert">Acesso profissional não autorizado.</div>
  return <>{children}</>
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { profile, loading } = useAuth()
  if (loading) return null
  if (profile?.role !== 'admin') return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<PublicLandingPage />} />
      <Route path="/inicio" element={<PublicLandingPage />} />
      <Route path="/reservar" element={<BookingPage />} />
      <Route path="/consulente" element={<ClientPortalPage />} />
      {/* Sala do consulente: pública via guest link */}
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
        <Route path="/treinar-cartas" element={<TrainCardsPage />} />
        <Route path="/tipos-de-leitura" element={<ReadingTypesAdminPage />} />
        <Route path="/usuarios" element={<AdminOnly><UsersAdminPage /></AdminOnly>} />
        <Route path="/nfc" element={<NfcAdminPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
