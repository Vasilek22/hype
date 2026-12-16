import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { supabase } from '../lib/supabase'
import { isUuid } from '../lib/utils'

// Локальная дата пользователя в формате YYYY-MM-DD (его часовой пояс, не UTC)
export function localDate(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// Отмечаем «сегодня заходил». Функция в базе сама решает: продолжить серию,
// начать заново или ничего не делать (если сегодня уже отмечено).
export async function touchStreak(day = localDate()) {
  const { data, error } = await supabase.rpc('touch_streak', { p_today: day })
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  if (!row) return null
  return { count: Number(row.out_count) || 0, lastDate: row.out_last_date }
}

// Сколько показывать на профиле. Если последний заход был раньше вчерашнего —
// серия сгорела, показываем 0 (даже если в базе ещё лежит старое число).
export function activeStreak(count, lastDate) {
  if (!count || !lastDate) return 0
  const last = new Date(`${lastDate}T00:00:00`)
  const today = new Date(`${localDate()}T00:00:00`)
  const diff = Math.round((today - last) / 86400000)
  return diff <= 1 ? count : 0
}

// Вызывай один раз в корне приложения (там, где уже известен user.id),
// тогда серия считается при любом входе, а не только при открытии профиля.
// Возвращает текущую серию или null, пока ответ не пришёл.
export function useStreak(userId) {
  const [streak, setStreak] = useState(null)

  useEffect(() => {
    if (!isUuid(userId)) {
      setStreak(null)
      return
    }
    let alive = true
    let doneDay = null

    const run = async () => {
      const day = localDate()
      if (day === doneDay) return
      try {
        const res = await touchStreak(day)
        if (alive && res) {
          doneDay = day
          setStreak(res.count)
        }
      } catch {
        // нет сети — попробуем при следующем открытии приложения
      }
    }

    run()
    // Приложение могло пролежать в фоне до полуночи — на новый день отмечаемся снова
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') run()
    })
    return () => {
      alive = false
      sub.remove()
    }
  }, [userId])

  return streak
}