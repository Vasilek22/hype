import { useState, useEffect, useCallback } from 'react'
import { View, Text, FlatList, StyleSheet, TouchableOpacity, Image, TextInput, ActivityIndicator } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { supabase } from '../lib/supabase'
import { humanizeError } from '../lib/utils'

const NEON = '#a3e635'

export default function FollowListScreen({ route, navigation }) {
  const { userId, type, title } = route.params
  const insets = useSafeAreaInsets()
  
  const [users, setUsers] = useState([])
  const [filtered, setFiltered] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  const loadUsers = useCallback(async () => {
    try {
      let query = supabase.from('follows').select(`
        profile:${type === 'followers' ? 'follower_id' : 'following_id'}(id, username, avatar_url, full_name)
      `)
      
      if (type === 'followers') {
        query = query.eq('following_id', userId)
      } else {
        query = query.eq('follower_id', userId)
      }

      const { data, error } = await query
      if (error) throw error
      
      const list = (data || []).map(item => item.profile).filter(Boolean)
      setUsers(list)
      setFiltered(list)
    } catch (e) {
      console.log(humanizeError(e))
    } finally {
      setLoading(false)
    }
  }, [userId, type])

  useEffect(() => { loadUsers() }, [loadUsers])

  const handleSearch = (text) => {
    setSearch(text)
    if (!text.trim()) return setFiltered(users)
    const lower = text.toLowerCase()
    setFiltered(users.filter(u => 
      u.username?.toLowerCase().includes(lower) || 
      u.full_name?.toLowerCase().includes(lower)
    ))
  }

  const renderItem = ({ item }) => (
    <TouchableOpacity 
      style={s.userRow} 
      onPress={() => navigation.push('UserProfile', { userId: item.id })}
    >
      {item.avatar_url ? (
        <Image source={{ uri: item.avatar_url }} style={s.avatar} />
      ) : (
        <View style={s.avatarPlaceholder}>
          <Text style={s.avatarLetter}>{item.username?.[0]?.toUpperCase()}</Text>
        </View>
      )}
      <View style={s.userInfo}>
        <Text style={s.name} numberOfLines={1}>{item.full_name || 'Без имени'}</Text>
        <Text style={s.username} numberOfLines={1}>@{item.username}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color="#3f3f46" />
    </TouchableOpacity>
  )

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={s.title}>{title}</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={s.searchBar}>
        <Ionicons name="search" size={20} color="#71717a" />
        <TextInput
          style={s.searchInput}
          placeholder="Поиск..."
          placeholderTextColor="#71717a"
          value={search}
          onChangeText={handleSearch}
        />
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={NEON} size="large" />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={u => u.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: 40 }}
          ListEmptyComponent={
            <Text style={s.emptyText}>Ничего не найдено</Text>
          }
        />
      )}
    </View>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 16 },
  backBtn: { padding: 8, backgroundColor: '#18181b', borderRadius: 12 },
  title: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#18181b', marginHorizontal: 16, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: '#27272a', marginBottom: 16 },
  searchInput: { flex: 1, color: '#fff', paddingVertical: 12, paddingHorizontal: 8, fontSize: 16 },
  userRow: { flexDirection: 'row', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#18181b' },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  avatarPlaceholder: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#27272a', justifyContent: 'center', alignItems: 'center' },
  avatarLetter: { color: '#fff', fontWeight: 'bold', fontSize: 20 },
  userInfo: { flex: 1, marginLeft: 12 },
  name: { color: '#fff', fontSize: 16, fontWeight: '600' },
  username: { color: '#a1a1aa', fontSize: 14 },
  emptyText: { color: '#71717a', textAlign: 'center', marginTop: 40 },
})