import { useState, useEffect, useCallback, useRef, memo } from 'react'
import {
  View, Text, FlatList, Image, StyleSheet,
  ActivityIndicator, RefreshControl, TouchableOpacity, TextInput,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useNavigation } from '@react-navigation/native'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { humanizeError } from '../lib/utils'

const PAGE = 40

const sanitizeQuery = (q) =>
  q.replace(/[%_\\,()*"'.:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50)

const UserRow = memo(function UserRow({ item, onPress }) {
  return (
    <TouchableOpacity style={s.userCard} activeOpacity={0.7} onPress={() => onPress(item)}>
      <View style={s.avatarContainer}>
        {item.avatar_url ? (
          <Image source={{ uri: item.avatar_url }} style={s.avatar} />
        ) : (
          <View style={s.avatarPlaceholder}>
            <Text style={s.avatarText}>{item.username?.[0]?.toUpperCase()}</Text>
          </View>
        )}
      </View>

      <View style={s.infoContainer}>
        <Text style={s.name} numberOfLines={1}>{item.full_name || 'Без имени'}</Text>
        <Text style={s.username} numberOfLines={1}>@{item.username}</Text>
        {!!item.bio && <Text style={s.bio} numberOfLines={1}>{item.bio}</Text>}
      </View>

      <Ionicons name="chevron-forward" size={20} color="#52525b" />
    </TouchableOpacity>
  )
})

export default function PeopleScreen() {
  const navigation = useNavigation()
  const { user } = useAuth()
  const myId = user?.id

  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')

  const reqId = useRef(0)
  const usersLen = useRef(0)
  const loadingMoreRef = useRef(false)

  useEffect(() => { usersLen.current = users.length }, [users.length])

  useEffect(() => {
    const t = setTimeout(() => setQuery(sanitizeQuery(search)), 300)
    return () => clearTimeout(t)
  }, [search])

  const buildQuery = useCallback((from) => {
    let q = supabase
      .from('profiles')
      .select('id, username, full_name, avatar_url, bio')
      .neq('id', myId)
      .order('username', { ascending: true })
      .range(from, from + PAGE - 1)
    if (query) q = q.or(`username.ilike.%${query}%,full_name.ilike.%${query}%`)
    return q
  }, [myId, query])

  const loadFirst = useCallback(async (isRefresh = false) => {
    if (!myId) return
    const id = ++reqId.current
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    try {
      const { data, error: err } = await buildQuery(0)
      if (id !== reqId.current) return
      if (err) {
        setError(humanizeError(err))
      } else {
        setUsers(data || [])
        setHasMore((data || []).length === PAGE)
        setError(null)
      }
    } catch (e) {
      if (id === reqId.current) setError(humanizeError(e))
    } finally {
      if (id === reqId.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [myId, buildQuery])

  useEffect(() => { loadFirst() }, [loadFirst])

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || !hasMore || loading || refreshing) return
    loadingMoreRef.current = true
    setLoadingMore(true)
    const id = reqId.current
    try {
      const { data, error: err } = await buildQuery(usersLen.current)
      if (id !== reqId.current || err) return
      setUsers((prev) => {
        const seen = new Set(prev.map((u) => u.id))
        return [...prev, ...(data || []).filter((u) => !seen.has(u.id))]
      })
      setHasMore((data || []).length === PAGE)
    } finally {
      loadingMoreRef.current = false
      setLoadingMore(false)
    }
  }, [hasMore, loading, refreshing, buildQuery])

  // 👇 ИСПРАВЛЕННЫЙ ПЕРЕХОД 👇
const openUser = useCallback(
  (item) => navigation.navigate('UserProfile', { userId: item.id }),
  [navigation]
)

  const renderItem = useCallback(({ item }) => <UserRow item={item} onPress={openUser} />, [openUser])

  return (
    <View style={s.container}>
      <View style={s.searchContainer}>
        <Ionicons name="search" size={20} color="#a1a1aa" style={s.searchIcon} />
        <TextInput
          style={s.searchInput}
          placeholder="Поиск людей..."
          placeholderTextColor="#a1a1aa"
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={50}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={10}>
            <Ionicons name="close-circle" size={20} color="#a1a1aa" />
          </TouchableOpacity>
        )}
      </View>

      {loading && users.length === 0 ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color="#a3e635" />
        </View>
      ) : (
        <FlatList
          data={users}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 20 }}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          initialNumToRender={12}
          windowSize={7}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => loadFirst(true)} tintColor="#a3e635" />
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator style={{ marginVertical: 16 }} color="#a3e635" /> : null
          }
          ListEmptyComponent={
            <View style={s.emptyState}>
              <Ionicons name={error ? 'cloud-offline-outline' : 'people-outline'} size={48} color="#27272a" />
              <Text style={s.emptyText}>
                {error || (query ? 'Пользователи не найдены' : 'Пока нет пользователей')}
              </Text>
              {!!error && (
                <TouchableOpacity style={s.retryBtn} onPress={() => loadFirst()}>
                  <Text style={s.retryText}>Повторить</Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}
    </View>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  searchContainer: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#18181b', margin: 16,
    paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: '#27272a',
  },
  searchIcon: { marginRight: 8 },
  searchInput: { flex: 1, color: '#fff', fontSize: 15, paddingVertical: 12 },
  userCard: {
    flexDirection: 'row', alignItems: 'center', padding: 16,
    borderBottomWidth: 1, borderBottomColor: '#18181b',
  },
  avatarContainer: { marginRight: 16 },
  avatar: { width: 50, height: 50, borderRadius: 25 },
  avatarPlaceholder: {
    width: 50, height: 50, borderRadius: 25, backgroundColor: '#27272a',
    justifyContent: 'center', alignItems: 'center',
  },
  avatarText: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  infoContainer: { flex: 1, justifyContent: 'center' },
  name: { color: '#fff', fontSize: 16, fontWeight: 'bold', marginBottom: 2 },
  username: { color: '#a3e635', fontSize: 14, marginBottom: 4 },
  bio: { color: '#a1a1aa', fontSize: 13 },
  emptyState: { alignItems: 'center', marginTop: 60, paddingHorizontal: 24 },
  emptyText: { color: '#666', marginTop: 10, textAlign: 'center' },
  retryBtn: { marginTop: 16, backgroundColor: '#a3e635', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20 },
  retryText: { color: '#000', fontWeight: 'bold' },
})