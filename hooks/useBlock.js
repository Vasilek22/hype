import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { isUuid } from '../lib/utils'

// Блокировка пользователя. Если peerId не передан (null) — хук неактивен.
export function useBlock(peerId) {
  const { user } = useAuth()
  const myId = user?.id
  const [isBlocked, setIsBlocked] = useState(false)
  const [busy, setBusy] = useState(false)

  const active = !!myId && isUuid(peerId) && peerId !== myId

  useEffect(() => {
    if (!active) {
      setIsBlocked(false)
      return
    }
    let cancelled = false
    supabase
      .from('blocks')
      .select('blocked_id')
      .eq('blocker_id', myId)
      .eq('blocked_id', peerId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setIsBlocked(!!data)
      })
    return () => {
      cancelled = true
    }
  }, [active, myId, peerId])

  const block = useCallback(async () => {
    if (!active) return
    setBusy(true)
    const { error } = await supabase
      .from('blocks')
      .insert({ blocker_id: myId, blocked_id: peerId })
    setBusy(false)
    if (error && error.code !== '23505') throw error
    setIsBlocked(true)
  }, [active, myId, peerId])

  const unblock = useCallback(async () => {
    if (!active) return
    setBusy(true)
    const { error } = await supabase
      .from('blocks')
      .delete()
      .eq('blocker_id', myId)
      .eq('blocked_id', peerId)
    setBusy(false)
    if (error) throw error
    setIsBlocked(false)
  }, [active, myId, peerId])

  return { isBlocked, busy, block, unblock }
}