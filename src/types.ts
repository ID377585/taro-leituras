import type { BirthDetails } from './services/natalChart'
export type Role = 'admin' | 'tarologist' | 'client'
export type Sex = 'masculino' | 'feminino' | 'nao_informado'

export interface Profile {
  id: string
  full_name: string
  role: Role
  active: boolean
}

export interface CardRow {
  id: number
  slug: string
  name: string
  arcana: 'maior' | 'menor'
  suit: string | null
  number: number | null
  group_id: number
  image_url: string | null
  keywords: string[]
  light_short: string
  light_long: string
  shadow_short: string
  shadow_long: string
  area_career: string
  area_love: string
  area_spiritual: string
  script_text: string
  extra: Record<string, unknown>
}

export interface ReadingPosition {
  index: number
  name: string
  description: string
}

export interface ReadingType {
  id: string
  slug: string
  name: string
  description: string
  positions: ReadingPosition[]
  card_count: number
  opening_text: string
  active: boolean
  sort: number
  duration_minutes: number
  price_cents: number
}

export type SessionStatus = 'scheduled' | 'live' | 'done' | 'canceled'

export interface ClientRow {
  id: string
  created_by: string
  full_name: string
  birth_date: string | null
  birth_details?: BirthDetails
  phone: string
  address: string
  sex: Sex
  email: string
  interest_names: string[]
  notes: string
  created_at: string
  updated_at: string
  user_id?: string | null
}

export interface Plan {
  id: string
  name: string
  description: string
  price_cents: number
  period_months: number
  active: boolean
  sort: number
}

export type SubscriptionStatus = 'pending' | 'active' | 'canceled' | 'expired' | 'risk_suspended'

export interface Subscription {
  id: string
  profile_id: string
  plan_id: string
  status: SubscriptionStatus
  started_at: string | null
  current_period_end: string | null
  created_at: string
}

export type PostStatus = 'draft' | 'scheduled' | 'publishing' | 'published' | 'partial' | 'failed'

export interface ScheduledPost {
  id: string
  created_by: string
  title: string
  caption: string
  media_path: string
  media_type: 'image' | 'video' | 'none'
  networks: string[]
  scheduled_at: string
  status: PostStatus
  results: Record<string, string>
  created_at: string
}

export interface SessionRow {
  id: string
  created_by: string
  client_id: string | null
  client_user_id: string | null
  booking_id: string | null
  scheduled_at: string | null
  reading_type_id: string | null
  reading_type_name: string
  spread_card_count?: number | null
  spread_positions?: ReadingPosition[] | null
  spread_duration_minutes?: number | null
  spread_script_config?: unknown
  status: SessionStatus
  room_code: string
  guest_token: string
  guest_link_active: boolean
  client_name: string
  client_birth_date: string | null
  client_birth_details?: BirthDetails
  client_phone: string
  client_address: string
  client_sex: Sex
  second_person_name: string
  second_person_birth_date: string | null
  second_person_sex: Sex
  interest_names: string[]
  question: string
  internal_notes: string
  report_text: string
  started_at: string
  ended_at: string | null
  created_at: string
}

export interface SessionCardRow {
  id: string
  session_id: string
  position: number
  card_id: number
  is_reversed: boolean
  source: 'camera' | 'manual' | 'template' | 'nfc'
  confidence: number | null
  revealed_at: string
}
