import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  const mounted = useRef(true)
  const profileReq = useRef(0)
  const loadedFor = useRef(null)
  const gotInitialEvent = useRef(false)

  const loadProfile = useCallback(async (userId) => {
    const req = ++profileReq.current
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle()

      if (req !== profileReq.current || !mounted.current) return
      if (error) console.warn('profile load error:', error.message)

      // 👇 ЛОГИКА ЕЖЕДНЕВНОГО ВХОДА (HYPE LVL) 👇
      if (data) {
        const today = new Date().toISOString().split('T')[0]
        if (data.last_login_date !== today) {
          // Начисляем +10 XP за вход
          await supabase.rpc('add_xp', { target_user_id: userId, amount: 10 })
          // Обновляем дату входа в БД
          await supabase.from('profiles').update({ last_login_date: today }).eq('id', userId)
          // Обновляем локальный стейт, чтобы уровень сразу вырос
          data.xp = (data.xp || 0) + 10
          data.last_login_date = today
        }
      }
      // 👆 КОНЕЦ ЛОГИКИ 👆

      setProfile(data ?? null)
    } catch (e) {
      console.warn('profile load failed:', e?.message)
    } finally {
      if (req === profileReq.current && mounted.current) setLoading(false)
    }
  }, [])

  const applySession = useCallback((event, newSession) => {
    setSession(newSession)

    if (!newSession?.user) {
      profileReq.current++
      loadedFor.current = null
      setProfile(null)
      setLoading(false)
      return
    }

    if (event === 'TOKEN_REFRESHED') return
    const uid = newSession.user.id
    if (loadedFor.current === uid && event !== 'USER_UPDATED') return
    loadedFor.current = uid

    setTimeout(() => loadProfile(uid), 0)
  }, [loadProfile])

  useEffect(() => {
    mounted.current = true

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      gotInitialEvent.current = true
      applySession(event, newSession)
    })

    supabase.auth.getSession().then(({ data: { session: s } }) => {
      if (!gotInitialEvent.current && mounted.current) applySession('INITIAL_SESSION', s)
    }).catch(() => {
      if (mounted.current) setLoading(false)
    })

    return () => {
      mounted.current = false
      subscription.unsubscribe()
    }
  }, [applySession])

  const user = session?.user ?? null
  const userId = user?.id

  const signUp = useCallback(async ({ email, password, username, fullName }) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { username, full_name: fullName } },
    })
    if (error) throw error
    return data
  }, [])

  const signIn = useCallback(async ({ email, password }) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    return data
  }, [])

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut()
    if (error) console.warn('signOut error:', error.message)
  }, [])

  const refreshProfile = useCallback(
    () => (userId ? loadProfile(userId) : Promise.resolve()),
    [userId, loadProfile]
  )

  const updateProfile = useCallback(async (fields) => {
    if (!userId) throw new Error('Нет активной сессии')
    const { data, error } = await supabase
      .from('profiles')
      .update(fields)
      .eq('id', userId)
      .select()
      .single()
    if (error) throw error
    setProfile(data)
    return data
  }, [userId])

  const value = useMemo(
    () => ({ session, user, profile, loading, signUp, signIn, signOut, refreshProfile, updateProfile }),
    [session, user, profile, loading, signUp, signIn, signOut, refreshProfile, updateProfile]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>')
  return ctx
}