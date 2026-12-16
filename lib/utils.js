const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v)

// UUID v4 для client_id сообщений (не секрет — нужен для идемпотентной отправки)
export function makeClientId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

// Уникальное имя realtime-канала. supabase-js возвращает уже существующий канал
// с тем же именем (даже если он ещё закрывается) — отсюда ошибка
// "cannot add postgres_changes callbacks after subscribe()".
export const uniqueChannel = (name) => `${name}:${Math.random().toString(36).slice(2, 10)}`

export function debounce(fn, ms) {
  let t
  const d = (...args) => {
    clearTimeout(t)
    t = setTimeout(() => fn(...args), ms)
  }
  d.cancel = () => clearTimeout(t)
  return d
}

const pad2 = (n) => String(n).padStart(2, '0')
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']

const toDate = (iso) => {
  const d = new Date(iso)
  return isNaN(d.getTime()) ? null : d
}

export function isSameDay(a, b) {
  const x = toDate(a)
  const y = toDate(b)
  if (!x || !y) return false
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate()
}

export function formatTime(iso) {
  const d = toDate(iso)
  return d ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}` : ''
}

// Разделитель дней в чате: «Сегодня», «Вчера», «12 декабря»
export function formatDayLabel(iso) {
  const d = toDate(iso)
  if (!d) return ''
  const now = new Date()
  if (isSameDay(iso, now.toISOString())) return 'Сегодня'
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (isSameDay(iso, yesterday.toISOString())) return 'Вчера'
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`
}

// Время в списке чатов: сегодня — часы, вчера — «Вчера», иначе дата
export function formatChatTime(iso) {
  const d = toDate(iso)
  if (!d) return ''
  const now = new Date()
  if (isSameDay(iso, now.toISOString())) return formatTime(iso)
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (isSameDay(iso, yesterday.toISOString())) return 'Вчера'
  if (d.getFullYear() === now.getFullYear()) return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}`
}

// Человекочитаемые тексты ошибок
export function humanizeError(e) {
  const msg = String(e?.message || e || '')
  const code = e?.code
  if (/rate_limit/.test(msg)) return 'Слишком много сообщений подряд. Подождите пару секунд.'
  if (/email rate limit/i.test(msg)) return 'Слишком много попыток. Попробуйте позже.'
  if (/Invalid login credentials/i.test(msg)) return 'Неверная почта или пароль.'
  if (/Email not confirmed/i.test(msg)) return 'Подтвердите email — мы отправили вам письмо.'
  if (/User already registered/i.test(msg)) return 'Пользователь с такой почтой уже зарегистрирован.'
  if (/Database error saving new user/i.test(msg)) return 'Не удалось создать аккаунт. Возможно, username уже занят.'
  if (/Network request failed|Failed to fetch|network/i.test(msg)) return 'Нет соединения с интернетом.'
  if (code === '42501' || /row-level security|permission denied/i.test(msg)) return 'Это действие недоступно.'
  if (code === '23505') return 'Такая запись уже существует.'
  return msg || 'Что-то пошло не так. Попробуйте ещё раз.'
}