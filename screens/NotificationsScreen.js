import { useState, useEffect, useCallback } from 'react'
import {
  View, Text, FlatList, Image, StyleSheet, TouchableOpacity,
  ActivityIndicator, RefreshControl,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useNavigation, useFocusEffect } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useNotifications } from '../hooks/useNotifications'

const NEON = '#a3e635'

const timeAgo = (dateString) => {
  if (!dateString) return ''
  const date = new Date(dateString)
  const now = new Date()
  const diff = Math.floor((now - date) / 1000)
  if (diff < 60) return 'только что'
  const min = Math.floor(diff / 60)
  if (min < 60) return `${min} мин назад`
  const hrs = Math.floor(min / 60)
  if (hrs < 24) return `${hrs} ч назад`
  return `${Math.floor(hrs / 24)} дн назад`
}

function FollowBackButton({ actorId }) {
  const { user } = useAuth()
  const myId = user?.id
  const [following, setFollowing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function check() {
      if (!myId || !actorId || myId === actorId) {
        setLoading(false)
        return
      }
      // 👇 Запрашиваем follower_id, а не id (колонки id в follows нет) 👇
      const { data, error } = await supabase
        .from('follows')
        .select('follower_id')
        .eq('follower_id', myId)
        .eq('following_id', actorId)
        .limit(1)

      if (error) {
        console.warn('follows check error:', error.message)
      }

      if (!cancelled) {
        setFollowing(Array.isArray(data) && data.length > 0)
        setLoading(false)
      }
    }
    check()
    return () => { cancelled = true }
  }, [myId, actorId])

  if (!myId || !actorId || myId === actorId) return null
  if (loading) return null

  const toggle = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (following) {
        await supabase
          .from('follows')
          .delete()
          .eq('follower_id', myId)
          .eq('following_id', actorId)
        setFollowing(false)
      } else {
        await supabase
          .from('follows')
          .insert({ follower_id: myId, following_id: actorId })
        setFollowing(true)
      }
    } catch (e) {
      console.warn('follow toggle error:', e?.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <TouchableOpacity
      style={following ? s.unfollowBtn : s.followBtn}
      onPress={toggle}
      disabled={busy}
      activeOpacity={0.8}
    >
      <Text style={following ? s.unfollowText : s.followText}>
        {following ? 'Вы подписаны' : 'Подписаться'}
      </Text>
    </TouchableOpacity>
  )
}

function NotificationRow({ item, onRead, onOpenProfile }) {
  const actor = item.actor || {}
  const actorId = actor.id || item.actor_id
  const username = actor.username || 'Пользователь'

  const handlePress = () => {
    if (!item.is_read) onRead(item.id)
    if (actorId && actorId !== item.user_id) {
      onOpenProfile(actorId)
    }
  }

  const getMessage = (type) => {
    switch (type) {
      case 'follow': return 'подписался на вас'
      case 'like': return 'оценил вашу публикацию'
      case 'comment': return 'оставил комментарий'
      default: return 'взаимодействовал с вами'
    }
  }

  const getIcon = (type) => {
    switch (type) {
      case 'follow': return 'person-add'
      case 'like': return 'heart'
      case 'comment': return 'chatbubble'
      default: return 'notifications'
    }
  }

  return (
    <TouchableOpacity
      style={[s.card, !item.is_read && s.unreadCard]}
      activeOpacity={0.7}
      onPress={handlePress}
    >
      <View style={s.avatarWrap}>
        {actor.avatar_url ? (
          <Image source={{ uri: actor.avatar_url }} style={s.avatar} />
        ) : (
          <View style={[s.avatar, s.avatarPlaceholder]}>
            <Text style={s.avatarLetter}>{username[0]?.toUpperCase() || '?'}</Text>
          </View>
        )}
        <View style={s.iconBadge}>
          <Ionicons name={getIcon(item.type)} size={12} color="#000" />
        </View>
      </View>

      <View style={s.content}>
        <Text style={s.text} numberOfLines={2}>
          <Text style={s.username}>@{username} </Text>
          {getMessage(item.type)}
        </Text>
        <Text style={s.time}>{timeAgo(item.created_at)}</Text>
      </View>

      {item.type === 'follow' && (
        <View style={s.actionCol}>
          <FollowBackButton actorId={actorId} />
        </View>
      )}

      {!item.is_read && <View style={s.unreadDot} />}
    </TouchableOpacity>
  )
}

export default function NotificationsScreen() {
  const navigation = useNavigation()
  const insets = useSafeAreaInsets()
  const { notifications, unreadCount, loading, markAsRead, markAllAsRead, reload } = useNotifications()
  const [refreshing, setRefreshing] = useState(false)

  useFocusEffect(
    useCallback(() => {
      reload()
    }, [reload])
  )

  const handleRefresh = async () => {
    setRefreshing(true)
    await reload()
    setRefreshing(false)
  }

  const openProfile = (userId) => {
    if (!userId) return
    navigation.navigate('Main', {
      screen: 'Profile',
      params: {
        screen: 'UserProfile',
        params: { userId },
      },
    })
  }

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>

        <View style={s.titleWrap}>
          <Text style={s.title}>Уведомления</Text>
          {unreadCount > 0 && (
            <View style={s.headerBadge}>
              <Text style={s.headerBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
            </View>
          )}
        </View>

        {unreadCount > 0 ? (
          <TouchableOpacity onPress={markAllAsRead} style={s.markAllBtn}>
            <Ionicons name="checkmark-done" size={22} color={NEON} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={NEON} />
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => (
            <NotificationRow
              item={item}
              onRead={markAsRead}
              onOpenProfile={openProfile}
            />
          )}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={NEON} />
          }
          ListEmptyComponent={
            <View style={s.emptyState}>
              <Ionicons name="notifications-off-outline" size={48} color="#27272a" />
              <Text style={s.emptyText}>У вас пока нет уведомлений</Text>
            </View>
          }
        />
      )}
    </View>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#18181b',
  },
  backBtn: { padding: 8, marginLeft: -8, width: 40 },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  headerBadge: {
    backgroundColor: NEON,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    minWidth: 20,
    alignItems: 'center',
  },
  headerBadgeText: { color: '#000', fontSize: 12, fontWeight: '900' },
  markAllBtn: { padding: 8, width: 40, alignItems: 'flex-end' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#111113',
    borderRadius: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#1f1f23',
  },
  unreadCard: {
    backgroundColor: 'rgba(163, 230, 53, 0.05)',
    borderColor: 'rgba(163, 230, 53, 0.3)',
  },

  avatarWrap: { position: 'relative', marginRight: 14 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  avatarPlaceholder: { backgroundColor: '#27272a', justifyContent: 'center', alignItems: 'center' },
  avatarLetter: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  iconBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    backgroundColor: NEON,
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#111113',
  },

  content: { flex: 1 },
  text: { color: '#e4e4e7', fontSize: 14, lineHeight: 20 },
  username: { color: '#fff', fontWeight: 'bold' },
  time: { color: '#71717a', fontSize: 12, marginTop: 4 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: NEON, marginLeft: 10 },

  actionCol: { marginLeft: 10 },
  followBtn: { backgroundColor: NEON, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  followText: { color: '#000', fontWeight: 'bold', fontSize: 12 },
  unfollowBtn: {
    backgroundColor: '#18181b',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#27272a',
  },
  unfollowText: { color: '#a1a1aa', fontWeight: '600', fontSize: 12 },

  emptyState: { alignItems: 'center', marginTop: 80 },
  emptyText: { color: '#666', marginTop: 12, fontSize: 15 },
})