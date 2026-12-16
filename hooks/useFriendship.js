import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

export function useFriendship(peerId) {
  const { user } = useAuth()
  const myId = user?.id
  
  const [friendship, setFriendship] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const fetchStatus = useCallback(async () => {
    if (!myId || !peerId || myId === peerId) {
      setLoading(false)
      return
    }
    // Ищем запись дружбы в любую сторону (я отправил / мне отправили)
    const { data, error } = await supabase
      .from('friendships')
      .select('*')
      .or(`and(requester_id.eq.${myId},addressee_id.eq.${peerId}),and(requester_id.eq.${peerId},addressee_id.eq.${myId})`)
      .maybeSingle()
      
    if (!error && data) setFriendship(data)
    else setFriendship(null)
    setLoading(false)
  }, [myId, peerId])

  useEffect(() => { fetchStatus() }, [fetchStatus])

  const sendRequest = async () => {
    if (!myId || !peerId || busy) return
    setBusy(true)
    const { data, error } = await supabase.from('friendships').insert({
      requester_id: myId, 
      addressee_id: peerId, 
      status: 'pending'
    }).select().single()
    
    if (!error) setFriendship(data)
    setBusy(false)
  }

  const acceptRequest = async () => {
    if (!friendship || busy) return
    setBusy(true)
    const { data, error } = await supabase.from('friendships')
      .update({ status: 'accepted' })
      .eq('id', friendship.id)
      .select().single()
      
    if (!error) setFriendship(data)
    setBusy(false)
  }

  const declineRequest = async () => {
    if (!friendship || busy) return
    setBusy(true)
    const { error } = await supabase.from('friendships')
      .delete()
      .eq('id', friendship.id)
      
    if (!error) setFriendship(null)
    setBusy(false)
  }

  return { 
    friendship, 
    loading, 
    busy, 
    sendRequest, 
    acceptRequest, 
    declineRequest, 
    removeFriend: declineRequest 
  }
}