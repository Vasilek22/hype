import { useState, useCallback } from 'react'
import { View, Text, FlatList, StyleSheet, TouchableOpacity, Image, ActivityIndicator, RefreshControl } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { humanizeError } from '../lib/utils'

export default function FriendsScreen({ navigation }) {
  const { user } = useAuth()
  const myId = user?.id

  const [friends, setFriends] = useState([])
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const loadFriends = useCallback(async () => {
    if (!myId) return
    try {
      // Загружаем всех друзей
      const { data: accepted, error: err1 } = await supabase
        .from('friendships')
        .select(`
          id, requester_id, addressee_id, status,
          requester:profiles!friendships_requester_id_fkey(id, username, avatar_url),
          addressee:profiles!friendships_addressee_id_fkey(id, username, avatar_url)
        `)
        .eq('status', 'accepted')
        .or(`requester_id.eq.${myId},addressee_id.eq.${myId}`)

      // Загружаем входящие заявки
      const { data: pending, error: err2 } = await supabase
        .from('friendships')
        .select(`
          id, requester_id,
          requester:profiles!friendships_requester_id_fkey(id, username, avatar_url)
        `)
        .eq('status', 'pending')
        .eq('addressee_id', myId)

      if (err1 || err2) throw err1 || err2

      // Парсим друзей (нам не важен кто отправил заявку, нам нужен профиль ДРУГОГО)
      const parsedFriends = (accepted || []).map(f => {
        const isMeRequester = f.requester_id === myId
        return {
          friendship_id: f.id,
          ...(isMeRequester ? f.addressee : f.requester)
        }
      })

      setFriends(parsedFriends)
      setRequests((pending || []).map(r => ({ friendship_id: r.id, ...r.requester })))
    } catch (e) {
      console.error(humanizeError(e))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [myId])

  useFocusEffect(useCallback(() => { loadFriends() }, [loadFriends]))

  const handleAccept = async (requestId) => {
    await supabase.from('friendships').update({ status: 'accepted' }).eq('id', requestId)
    loadFriends()
  }

  const handleDecline = async (requestId) => {
    await supabase.from('friendships').delete().eq('id', requestId)
    loadFriends()
  }

  const UserRow = ({ item, isRequest }) => (
    <View style={s.row}>
      <TouchableOpacity style={s.userInfo} onPress={() => navigation.navigate('UserProfile', { userId: item.id })}>
        {item.avatar_url ? (
          <Image source={{ uri: item.avatar_url }} style={s.avatar} />
        ) : (
          <View style={s.avatarPlaceholder}><Text style={s.avatarLetter}>{item.username?.[0]?.toUpperCase()}</Text></View>
        )}
        <Text style={s.username}>@{item.username}</Text>
      </TouchableOpacity>

      {isRequest ? (
        <View style={s.actions}>
          <TouchableOpacity style={s.acceptBtn} onPress={() => handleAccept(item.friendship_id)}>
            <Ionicons name="checkmark" size={20} color="#000" />
          </TouchableOpacity>
          <TouchableOpacity style={s.declineBtn} onPress={() => handleDecline(item.friendship_id)}>
            <Ionicons name="close" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity style={s.msgBtn} onPress={() => navigation.navigate('ChatRoom', { userId: item.id, username: item.username })}>
          <Ionicons name="chatbubble-outline" size={18} color="#a3e635" />
        </TouchableOpacity>
      )}
    </View>
  )

  if (loading) return <View style={s.center}><ActivityIndicator size="large" color="#a3e635" /></View>

  return (
    <View style={s.container}>
      <FlatList
        data={[]} // Пустой основной список, используем Header
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadFriends() }} tintColor="#a3e635" />}
        ListHeaderComponent={
          <>
            {requests.length > 0 && (
              <View style={s.section}>
                <Text style={s.title}>Заявки в друзья ({requests.length})</Text>
                {requests.map(req => <UserRow key={req.id} item={req} isRequest={true} />)}
              </View>
            )}

            <View style={s.section}>
              <Text style={s.title}>Мои друзья ({friends.length})</Text>
              {friends.length === 0 ? (
                <Text style={s.emptyText}>У вас пока нет друзей. Найдите их в профилях!</Text>
              ) : (
                friends.map(f => <UserRow key={f.id} item={f} isRequest={false} />)
              )}
            </View>
          </>
        }
      />
    </View>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#09090b' },
  section: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#18181b' },
  title: { color: '#fff', fontSize: 18, fontWeight: 'bold', marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  userInfo: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  avatar: { width: 50, height: 50, borderRadius: 25 },
  avatarPlaceholder: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#27272a', justifyContent: 'center', alignItems: 'center' },
  avatarLetter: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  username: { color: '#fff', fontSize: 16, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 8 },
  acceptBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#a3e635', justifyContent: 'center', alignItems: 'center' },
  declineBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#27272a', justifyContent: 'center', alignItems: 'center' },
  msgBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(163, 230, 53, 0.1)', justifyContent: 'center', alignItems: 'center' },
  emptyText: { color: '#666', fontSize: 15 },
})