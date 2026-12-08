import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import AmbientPlayer from './AmbientPlayer'
import RouteTransition from './RouteTransition'

export default function Layout() {
  const { profile, signOut } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <div aria-hidden="true" style={{fontSize:30,lineHeight:1}}>✦</div>
          <div>
            <div className="kicker">Tarô Leituras</div>
            <h1>Central profissional</h1>
          </div>
        </div>
        <button
          className="menu-toggle"
          aria-label="Abrir menu"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
        >
          {open ? '✕' : '☰'}
        </button>
        <nav className={open ? 'open' : ''}>
          <NavLink to="/painel" end onClick={close}>Dashboard</NavLink>
          <NavLink to="/nova-leitura" onClick={close}>Nova leitura</NavLink>
          <NavLink to="/historico" onClick={close}>Histórico</NavLink>
          <NavLink to="/clientes" onClick={close}>Clientes</NavLink>
          <NavLink to="/tipos-de-leitura" onClick={close}>Tiragens</NavLink>
          <NavLink to="/cartas" onClick={close}>Cartas</NavLink>
          <NavLink to="/consultas" onClick={close}>Agenda de consultas</NavLink>
          <NavLink to="/agendar" onClick={close}>Publicações</NavLink>
          <NavLink to="/planos" onClick={close}>Planos</NavLink>
          <NavLink to="/nfc" onClick={close}>Meu kit / NFC</NavLink>
          <NavLink to="/configuracoes" onClick={close}>Minha conta</NavLink>
          <NavLink to="/inicio" onClick={close}>Site público</NavLink>
          {isAdmin && <><NavLink to="/biblioteca-de-roteiros" onClick={close}>Biblioteca de roteiros</NavLink><NavLink to="/seguranca" onClick={close}>Segurança</NavLink><NavLink to="/kits" onClick={close}>Kits</NavLink><NavLink to="/usuarios" onClick={close}>Usuários</NavLink></>}
          <button className="btn ghost sm nav-signout" onClick={signOut}>Sair</button>
        </nav>
        <button className="btn ghost sm topbar-signout" onClick={signOut}>Sair</button>
      </header>
      <div className="muted" style={{ marginTop: -14, marginBottom: 18, fontSize: 12.5 }}>
        Conectado como <strong>{profile?.full_name || '…'}</strong> ({profile?.role === 'admin' ? 'ADMIN' : 'TARÓLOGO'})
      </div>
      <AmbientPlayer />
      <RouteTransition />
    </div>
  )
}
