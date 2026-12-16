import { useState, useEffect, useCallback, useRef, memo } from 'react'
import {
  View, Text, FlatList, Image, StyleSheet, TouchableOpacity, ActivityIndicator,
  RefreshControl, TextInput,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useNavigation, useFocusEffect } from '@react-navigation/native'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { debounce, uniqueChannel, formatChatTime, humanizeError } from '../lib/utils'

import { NewGroup, GroupChat } from '../components/Groups'

const ChatRow = memo(function ChatRow({ item, myId, onPress }) {
  const unread = Number(item.unread_count) || 0
  const mine = item.last_sender_id === myId
  const text = (item.last_content || '').trim()

  let preview
  if (item.last_deleted) preview = 'Сообщение удалено'
  else if (text) preview = `${mine ? 'Вы: ' : ''}${text}`
  else preview = mine ? 'Вы: Вложение' : 'Вложение'

  return (
    <TouchableOpacity style={s.chatCard} activeOpacity={0.7} onPress={() => onPress(item)}>
      {item.avatar_url ? (
        <Image source={{ uri: item.avatar_url }} style={s.avatar} />
      ) : (
        <View style={s.avatarPlaceholder}>
          <Text style={s.avatarText}>{item.username?.[0]?.toUpperCase() || '?'}</Text>
        </View>
      )}

      <View style={s.textContainer}>
        <View style={s.topLine}>
          <Text style={s.name} numberOfLines={1}>@{item.username}</Text>
          <Text style={[s.time, unread > 0 && s.timeUnread]}>{formatChatTime(item.last_created_at)}</Text>
        </View>
        <View style={s.bottomLine}>
          <Text
            style={[s.lastMsg, unread > 0 && s.lastMsgUnread, item.last_deleted && s.lastMsgDeleted]}
            numberOfLines={1}
          >
            {preview}
          </Text>
          {unread > 0 && (
            <View style={s.badge}>
              <Text style={s.badgeText}>{unread > 99 ? '99+' : unread}</Text>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  )
})

export default function ChatsScreen() {
  const { user } = useAuth()
  const myId = user?.id
  const navigation = useNavigation()

  const [chats, setChats] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)
  const reqId = useRef(0)
  const [query, setQuery] = useState('')
  const [groups, setGroups] = useState([])
  const [creating, setCreating] = useState(false)
  const [group, setGroup] = useState(null)

  const loadGroups = useCallback(async () => {
    const { data } = await supabase.from('groups').select('id, name').order('created_at', { ascending: false })
    if (data) setGroups(data)
  }, [])

  const loadChats = useCallback(async () => {
    if (!myId) return
    const id = ++reqId.current
    try {
      const { data, error: err } = await supabase.rpc('get_conversations')
      if (id !== reqId.current) return
      if (err) setError(humanizeError(err))
      else {
        setError(null)
        setChats(data || [])
      }
    } catch (e) {
      if (id === reqId.current) setError(humanizeError(e))
    } finally {
      if (id === reqId.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [myId])

  useFocusEffect(useCallback(() => { loadChats(); loadGroups() }, [loadChats, loadGroups]))

  useEffect(() => {
    if (!myId) return
    const debounced = debounce(loadChats, 300)
    const common = { schema: 'public', table: 'messages' }

    const channel = supabase
      .channel(uniqueChannel(`chats:${myId}`))
      .on('postgres_changes', { ...common, event: 'INSERT', filter: `receiver_id=eq.${myId}` }, debounced)
      .on('postgres_changes', { ...common, event: 'INSERT', filter: `sender_id=eq.${myId}` }, debounced)
      .on('postgres_changes', { ...common, event: 'UPDATE', filter: `receiver_id=eq.${myId}` }, debounced)
      .subscribe()

    return () => {
      debounced.cancel()
      supabase.removeChannel(channel)
    }
  }, [myId, loadChats])

  const openChat = useCallback((item) => {
    navigation.navigate('ChatRoom', { userId: item.peer_id, username: item.username })
  }, [navigation])

  const renderItem = useCallback(
    ({ item }) => <ChatRow item={item} myId={myId} onPress={openChat} />,
    [myId, openChat]
  )

  if (loading) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color="#a3e635" />
      </View>
    )
  }

  const filtered = chats.filter((c) =>
    c.username?.toLowerCase().includes(query.trim().toLowerCase())
  )

  return (
    <View style={s.container}>
      {/* Поиск всегда закреплён сверху */}
      <TextInput
        style={s.search}
        placeholder="Поиск по чатам"
        placeholderTextColor="#71717a"
        value={query}
        onChangeText={setQuery}
      />

      {error && chats.length === 0 ? (
        <View style={s.center}>
          <Ionicons name="cloud-offline-outline" size={48} color="#52525b" />
          <Text style={s.emptyText}>{error}</Text>
          <TouchableOpacity style={s.actionBtn} onPress={() => { setLoading(true); loadChats() }}>
            <Text style={s.actionText}>Повторить</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.peer_id}
          renderItem={renderItem}
          initialNumToRender={12}
          windowSize={7}
          ListHeaderComponent={
            groups.length > 0 ? (
              <View>
                {groups.map((g) => (
                  <TouchableOpacity key={g.id} style={s.chatCard} onPress={() => setGroup(g)}>
                    <View style={s.avatarPlaceholder}>
                      <Ionicons name="people" size={22} color="#a3e635" />
                    </View>
                    <Text style={s.name} numberOfLines={1}>{g.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); loadChats(); loadGroups() }}
              tintColor="#a3e635"
            />
          }
          contentContainerStyle={filtered.length === 0 ? { flexGrow: 1 } : undefined}
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Ionicons name="chatbubbles-outline" size={48} color="#27272a" />
              <Text style={s.emptyText}>У вас пока нет сообщений</Text>
              <TouchableOpacity style={s.actionBtn} onPress={() => navigation.navigate('People')}>
                <Text style={s.actionText}>Найти людей</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      <TouchableOpacity style={s.fab} onPress={() => setCreating(true)} accessibilityLabel="Новая беседа">
        <Ionicons name="add" size={28} color="#000" />
      </TouchableOpacity>

      {creating && (
        <NewGroup
          friends={chats}
          onClose={() => setCreating(false)}
          onCreated={(g) => { setCreating(false); setGroup(g); loadGroups() }}
        />
      )}
      {group && <GroupChat group={group} myId={myId} onClose={() => setGroup(null)} />}
    </View>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b', width: '100%', maxWidth: 820, alignSelf: 'center' },
  search: {
    marginHorizontal: 12, marginTop: 12, marginBottom: 4,
    backgroundColor: '#18181b', borderRadius: 20, color: '#fff',
    paddingHorizontal: 16, paddingVertical: 10, fontSize: 15,
  },
  fab: {
    position: 'absolute', right: 20, bottom: 20, width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#a3e635', justifyContent: 'center', alignItems: 'center',
  },
  center: { flex: 1, backgroundColor: '#09090b', justifyContent: 'center', alignItems: 'center', padding: 24 },
  chatCard: {
    flexDirection: 'row', padding: 16, borderBottomWidth: 1,
    borderBottomColor: '#18181b', alignItems: 'center',
  },
  avatar: { width: 50, height: 50, borderRadius: 25, marginRight: 16 },
  avatarPlaceholder: {
    width: 50, height: 50, borderRadius: 25, backgroundColor: '#27272a',
    justifyContent: 'center', alignItems: 'center', marginRight: 16,
  },
  avatarText: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  textContainer: { flex: 1 },
  topLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  name: { color: '#fff', fontSize: 16, fontWeight: 'bold', flex: 1, marginRight: 8 },
  time: { color: '#52525b', fontSize: 12 },
  timeUnread: { color: '#a3e635' },
  bottomLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lastMsg: { color: '#a1a1aa', fontSize: 14, flex: 1 },
  lastMsgUnread: { color: '#e4e4e7', fontWeight: '600' },
  lastMsgDeleted: { fontStyle: 'italic', color: '#71717a' },
  badge: {
    minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#a3e635',
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6, marginLeft: 8,
  },
  badgeText: { color: '#000', fontSize: 12, fontWeight: 'bold' },
  emptyBox: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 24 },
  emptyText: { color: '#666', textAlign: 'center', marginTop: 12, fontSize: 15 },
  actionBtn: { marginTop: 16, backgroundColor: '#a3e635', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20 },
  actionText: { color: '#000', fontWeight: 'bold' },
})