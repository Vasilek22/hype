import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { Alert } from 'react-native'

export function useFollow(peerId) {
  const { user } = useAuth()
  const myId = user?.id
  
  const [isFollowing, setIsFollowing] = useState(false)
  const [isFollowingMe, setIsFollowingMe] = useState(false)
  const [busy, setBusy] = useState(false)

  const active = !!myId && !!peerId && peerId !== myId

  const checkStatus = useCallback(async () => {
    if (!active) return
    const { data } = await supabase
      .from('follows')
      .select('follower_id, following_id')
      .or(`and(follower_id.eq.${myId},following_id.eq.${peerId}),and(follower_id.eq.${peerId},following_id.eq.${myId})`)
    
    if (data) {
      setIsFollowing(data.some(f => f.follower_id === myId && f.following_id === peerId))
      setIsFollowingMe(data.some(f => f.follower_id === peerId && f.following_id === myId))
    }
  }, [myId, peerId, active])

  useEffect(() => {
    checkStatus()
  }, [checkStatus])

  const follow = async () => {
    if (!active || busy) return
    setBusy(true)
    
    const { error } = await supabase
      .from('follows')
      .insert({ follower_id: myId, following_id: peerId })
      
    setBusy(false)
    
    if (error) {
      // 👇 ВЫВОДИМ ТОЧНУЮ ОШИБКУ В КОНСОЛЬ 👇
      console.error('Ошибка при подписке:', error.message, error.details)
      Alert.alert('Ошибка', 'Не удалось подписаться. Попробуйте позже.')
    } else {
      setIsFollowing(true)
      if (isFollowingMe) {
        Alert.alert('Друзья', 'Вы теперь друзья!')
      }
    }
  }

  const unfollow = async () => {
    if (!active || busy) return
    setBusy(true)
    const { error } = await supabase
      .from('follows')
      .delete()
      .eq('follower_id', myId)
      .eq('following_id', peerId)
      
    setBusy(false)
    
    if (error) {
      console.error('Ошибка при отписке:', error.message)
    } else {
      setIsFollowing(false)
    }
  }

  return { isFollowing, isFollowingMe, busy, follow, unfollow }
}