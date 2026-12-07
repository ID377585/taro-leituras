export interface SessionChatMessage {
  id: string
  from: 'host' | 'guest'
  text: string
  at: number
}

export default function SessionChat({
  open, side, messages, draft, setDraft, onSend, onClose, disabled = false,
}: {
  open: boolean
  side: 'host' | 'guest'
  messages: SessionChatMessage[]
  draft: string
  setDraft: (value: string) => void
  onSend: () => void
  onClose: () => void
  disabled?: boolean
}) {
  if (!open) return null
  return <section className="session-chat" aria-label="Chat de suporte durante a consulta">
    <header><strong>Chat da consulta</strong><button type="button" onClick={onClose} aria-label="Fechar chat">×</button></header>
    <div className="session-chat-list" aria-live="polite">
      {messages.length === 0 && <p>Use o chat se houver dificuldade de áudio ou se precisar enviar uma mensagem curta.</p>}
      {messages.map(message => <div key={message.id} className={`session-chat-msg ${message.from === side ? 'mine' : ''}`}>
        <small>{message.from === side ? 'Você' : side === 'host' ? 'Consulente' : 'Profissional'}</small>
        <span>{message.text}</span>
      </div>)}
    </div>
    <form onSubmit={event => { event.preventDefault(); onSend() }}>
      <input aria-label="Mensagem do chat" maxLength={500} value={draft} onChange={e => setDraft(e.target.value)}
        placeholder={disabled ? 'Aguarde a entrada na consulta' : 'Digite uma mensagem…'} disabled={disabled}/>
      <button type="submit" disabled={disabled || !draft.trim()}>Enviar</button>
    </form>
  </section>
}
