import { useEffect, useState, useCallback } from 'react'
import { AppState } from 'react-native'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { uniqueChannel } from '../lib/utils'

export function useUnreadCount() {
  const { user } = useAuth()
  const myId = user?.id
  const [count, setCount] = useState(0)

  const fetchCount = useCallback(async () => {
    if (!myId) return
    const { count: c, error } = await supabase
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('receiver_id', myId)
      .eq('is_read', false)
      .is('deleted_at', null)
    if (!error) setCount(c || 0)
  }, [myId])

  useEffect(() => {
    if (!myId) return
    fetchCount()

    const channel = supabase
      .channel(uniqueChannel(`unread:${myId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `receiver_id=eq.${myId}` }, () => {
        fetchCount()
      })
      .subscribe()

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchCount()
    })

    return () => {
      sub.remove()
      supabase.removeChannel(channel)
    }
  }, [myId, fetchCount])

  return count
}