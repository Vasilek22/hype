import { useState, useEffect, useCallback, useRef } from 'react'
import { AppState } from 'react-native'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { uniqueChannel } from '../lib/utils'

export function useNotifications() {
  const { user, profile } = useAuth()
  const myId = user?.id || profile?.id

  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)

  const reqId = useRef(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const load = useCallback(async () => {
    if (!myId) {
      setNotifications([])
      setUnreadCount(0)
      setLoading(false)
      return
    }
    const id = ++reqId.current

    const { data: rows, error } = await supabase
      .from('notifications')
      .select('id, is_read, created_at, type, actor_id, post_id')
      .eq('user_id', myId)
      .order('created_at', { ascending: false })
      .limit(50)

    if (id !== reqId.current || !mounted.current) return

    if (error) {
      console.warn('notifications load error:', error.message)
      setLoading(false)
      return
    }

    const list = rows || []
    const actorIds = [...new Set(list.map((n) => n.actor_id).filter(Boolean))]
    let profilesMap = {}

    if (actorIds.length > 0) {
      const { data: profiles, error: pErr } = await supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url')
        .in('id', actorIds)

      if (pErr) console.warn('profiles load error:', pErr.message)
      if (profiles) {
        profilesMap = profiles.reduce((acc, p) => {
          acc[p.id] = p
          return acc
        }, {})
      }
    }

    if (id !== reqId.current || !mounted.current) return

    const merged = list.map((n) => ({
      ...n,
      actor: profilesMap[n.actor_id] || null,
    }))

    setNotifications(merged)
    setUnreadCount(merged.filter((n) => !n.is_read).length)
    setLoading(false)
  }, [myId])

  useEffect(() => {
    load()
  }, [load])

  // Realtime + резервное обновление каждые 7 секунд
  useEffect(() => {
    if (!myId) return

    const channel = supabase
      .channel(uniqueChannel(`notifs:${myId}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${myId}` },
        () => { load() }
      )
      .subscribe()

    const interval = setInterval(() => {
      if (AppState.currentState === 'active') load()
    }, 7000)

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load()
    })

    return () => {
      clearInterval(interval)
      sub.remove()
      supabase.removeChannel(channel)
    }
  }, [myId, load])

  const markAsRead = useCallback(async (notificationId) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
    )
    setUnreadCount((prev) => Math.max(0, prev - 1))

    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId)
  }, [])

  const markAllAsRead = useCallback(async () => {
    if (!myId) return
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    setUnreadCount(0)

    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', myId)
      .eq('is_read', false)
  }, [myId])

  return { notifications, unreadCount, loading, markAsRead, markAllAsRead, reload: load }
}