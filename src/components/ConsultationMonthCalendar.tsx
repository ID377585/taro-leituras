import { useMemo, useState } from 'react'

const brTimeZone = 'America/Sao_Paulo'
const weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const getTodayInBrazil = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: brTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())
const utcDate = (iso: string) => new Date(iso + 'T12:00:00Z')
const dateISO = (date: Date) => date.toISOString().slice(0, 10)
const lastAllowedDay = (start: string) => {
  const date = utcDate(start)
  date.setUTCDate(date.getUTCDate() + 180)
  return dateISO(date)
}

export type CalendarDateChange = (date: string) => void

type Props = {
  selectedDay: string
  onChange: CalendarDateChange
  publishedDays: Set<string>
}

export default function ConsultationMonthCalendar({ selectedDay, onChange, publishedDays }: Props) {
  const [today] = useState(getTodayInBrazil)
  const maxDate = useMemo(() => lastAllowedDay(today), [today])
  const [month, setMonth] = useState(() => (selectedDay || today).slice(0, 7) + '-01')

  const current = useMemo(() => utcDate(month), [month])
  const monthText = useMemo(() => new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'UTC', month: 'long', year: 'numeric',
  }).format(current), [current])

  const days = useMemo(() => {
    const year = current.getUTCFullYear()
    const index = current.getUTCMonth()
    const offset = (current.getUTCDay() + 6) % 7
    const count = new Date(Date.UTC(year, index + 1, 0)).getUTCDate()
    const cells: Array<{ day: number; key: string } | null> =
      Array.from({ length: offset }, () => null)
    for (let day = 1; day <= count; day++) {
      const key = year + '-' + String(index + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0')
      cells.push({ day, key })
    }
    return cells
  }, [current])

  const previous = () => {
    const prior = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 1, 1))
    setMonth(dateISO(prior))
  }
  const next = () => {
    const nextMonth = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 1))
    setMonth(dateISO(nextMonth))
  }
  const atFirstMonth = month.slice(0, 7) <= today.slice(0, 7)
  const atLastMonth = month.slice(0, 7) >= maxDate.slice(0, 7)

  return <div className="pf-calendar" aria-label="Calendário de datas para solicitar consulta">
    <div className="pf-calendar-toolbar">
      <strong aria-live="polite">{monthText.charAt(0).toUpperCase() + monthText.slice(1)}</strong>
      <div className="pf-calendar-controls">
        <button type="button" onClick={previous} disabled={atFirstMonth}
          aria-label="Mês anterior" title="Mês anterior">‹</button>
        <button type="button" onClick={next} disabled={atLastMonth}
          aria-label="Próximo mês" title="Próximo mês">›</button>
      </div>
    </div>
    <div className="pf-calendar-weekdays" aria-hidden="true">
      {weekdays.map(day => <span key={day}>{day}</span>)}
    </div>
    <div className="pf-calendar-days" role="group" aria-label={'Selecione um dia em ' + monthText}>
      {days.map((day, index) => !day
        ? <span className="pf-calendar-blank" aria-hidden="true" key={'blank-' + index}/>
        : <button key={day.key} type="button" className="pf-calendar-day"
            disabled={day.key < today || day.key > maxDate}
            aria-pressed={selectedDay === day.key}
            aria-label={new Intl.DateTimeFormat('pt-BR', {
              timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
            }).format(utcDate(day.key)) + (publishedDays.has(day.key) ? ', horários publicados' : ', solicitar horário')}
            onClick={() => onChange(day.key)}>
            <span>{day.day}</span>
            {publishedDays.has(day.key) && <i className="pf-calendar-available-dot" aria-hidden="true"/>}
          </button>
      )}
    </div>
    <div className="pf-calendar-legend">
      <span><i aria-hidden="true" className="pf-calendar-available-dot"/> Horários publicados</span>
      <span>Outros dias: solicitação sujeita à confirmação</span>
    </div>
  </div>
}
