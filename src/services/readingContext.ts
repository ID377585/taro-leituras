// Somente categorias de vínculos declarados, sem inferências sobre pessoas.
const relationshipGroups = [
  { label: 'Família', values: ['Filho','Filha','Pai','Mãe','Irmão','Irmã','Neto','Neta','Avô','Avó','Bisavô','Bisavó','Tio','Tia','Sobrinho','Sobrinha','Primo','Prima','Padrasto','Madrasta','Enteado','Enteada','Sogro','Sogra','Genro','Nora','Cunhado','Cunhada','Padrinho','Madrinha','Afilhado','Afilhada'], question: 'Que formas de diálogo e limites podem favorecer seus vínculos familiares?' },
  { label: 'Relacionamentos', values: ['Marido','Mulher / esposa','Namorado','Namorada','Noivo','Noiva','Companheiro','Companheira','Amante','Ficante','Ex-marido','Ex-mulher','Ex-namorado','Ex-namorada','Ex-companheiro','Ex-companheira','Interesse amoroso'], question: 'Quais valores e limites você gostaria de respeitar em seus relacionamentos?' },
  { label: 'Social e profissional', values: ['Amigo','Amiga','Conhecido','Conhecida','Vizinho','Vizinha','Colega de trabalho','Chefe','Funcionário','Sócio','Sócia','Cliente','Professor','Professora','Outro vínculo'], question: 'Que atitudes concretas ajudam a cultivar relações respeitosas no cotidiano?' },
]

export function relationshipContext(people: unknown) {
  if (!Array.isArray(people)) return []
  const selected = new Set<string>()
  for (const p of people) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.relationships)) continue
    for (const r of p.relationships) if (typeof r === 'string') selected.add(r)
  }
  return relationshipGroups.map(g => ({ label: g.label, relationships: g.values.filter(r => selected.has(r)), question: g.question }))
    .filter(g => g.relationships.length > 0)
}

// Armazena exclusivamente a posição numérica; nenhum texto ou nome do cliente.
type BookmarkStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export const bookmarkKey = (owner: string, session: string) => 'taro:tp:v1:' + owner + ':' + session
export function readBookmark(store: BookmarkStore, key: string): number {
  try {
    const raw = store.getItem(key)
    if (!raw) return 0
    const value = Number(raw)
    return Number.isFinite(value) && value >= 0 ? value : 0
  } catch { return 0 }
}
export function saveBookmark(store: BookmarkStore, key: string, offset: number) {
  if (!Number.isFinite(offset) || offset < 0) return
  try { store.setItem(key, String(Math.round(offset))) } catch { /* armazenamento indisponível */ }
}
export function clearBookmark(store: BookmarkStore, key: string) {
  try { store.removeItem(key) } catch { /* armazenamento indisponível */ }
}
