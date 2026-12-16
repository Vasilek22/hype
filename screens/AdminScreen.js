import { useState, useEffect, useCallback, useMemo } from 'react'
import {
  View, Text, FlatList, Image, TouchableOpacity, TextInput, StyleSheet,
  ActivityIndicator, Alert, RefreshControl, ScrollView,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { useIsAdmin } from '../hooks/useIsAdmin'
import { humanizeError } from '../lib/utils'
import ImageViewer from '../components/ImageViewer'

const NEON = '#a3e635'
const TABS = [
  { key: 'overview', label: 'Обзор',   icon: 'stats-chart-outline' },
  { key: 'users',    label: 'Люди',    icon: 'people-outline' },
  { key: 'reports',  label: 'Жалобы',  icon: 'flag-outline' },
  { key: 'feedback', label: 'Идеи',    icon: 'chatbox-ellipses-outline' },
  { key: 'content',  label: 'Контент', icon: 'albums-outline' },
]

const POST_FIELDS = `
  id, content, image_url, created_at, author_id, likes_count, comments_count,
  author:profiles!posts_author_id_fkey(id, username, avatar_url, full_name)
`

const COMMENT_FIELDS = `
  id, content, post_id, created_at, author_id,
  author:profiles!comments_author_id_fkey(id, username, avatar_url, full_name)
`

async function fetchStoriesWithAuthors(ids) {
  if (!ids.length) return []
  const { data: stories, error } = await supabase
    .from('stories')
    .select('id, title, cover_url, video_url, created_at, user_id')
    .in('id', ids)
  if (error) throw error
  const rows = stories || []
  const userIds = [...new Set(rows.map(s => s.user_id))]
  if (!userIds.length) return rows

  const { data: profiles, error: pErr } = await supabase
    .from('profiles')
    .select('id, username, avatar_url, full_name')
    .in('id', userIds)
  if (pErr) throw pErr

  const map = new Map((profiles || []).map(p => [p.id, p]))
  return rows.map(s => ({ ...s, author: map.get(s.user_id) || null }))
}

const FEEDBACK_CAT_LABEL = {
  bug:   'Баг',
  idea:  'Идея',
  other: 'Другое',
}
const FEEDBACK_CAT_COLOR = {
  bug:   { borderColor: '#ef4444' },
  idea:  { borderColor: '#fbbf24' },
  other: { borderColor: '#71717a' },
}
const FEEDBACK_STATUS_LABEL = {
  new:         'Новое',
  in_progress: 'В работе',
  resolved:    'Решено',
  rejected:    'Отклонено',
}
const FEEDBACK_STATUS_COLOR = {
  new:         '#a3e635',
  in_progress: '#fbbf24',
  resolved:    '#71717a',
  rejected:    '#ef4444',
}

function StatCard({ icon, label, value, highlight }) {
  return (
    <View style={[s.statCard, highlight && { borderColor: '#f59e0b' }]}>
      <Ionicons name={icon} size={22} color={highlight ? '#f59e0b' : NEON} />
      <Text style={s.statValue}>{value ?? '—'}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  )
}

function IconBtn({ icon, color = '#a1a1aa', onPress, busy }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={busy} hitSlop={8} style={s.iconBtn}>
      {busy ? <ActivityIndicator size="small" color={color} /> : <Ionicons name={icon} size={20} color={color} />}
    </TouchableOpacity>
  )
}

function Avatar({ profile, size = 32 }) {
  return profile?.avatar_url ? (
    <Image source={{ uri: profile.avatar_url }} style={{ width: size, height: size, borderRadius: size / 2 }} />
  ) : (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#27272a', justifyContent: 'center', alignItems: 'center' }}>
      <Ionicons name="person" size={size * 0.55} color="#71717a" />
    </View>
  )
}

function formatDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

export default function AdminScreen({ navigation }) {
  const insets = useSafeAreaInsets()
  const admin = useIsAdmin()
  const [tab, setTab] = useState('overview')

  const [stats, setStats] = useState(null)
  const [users, setUsers] = useState([])
  const [reports, setReports] = useState([])
  const [feedback, setFeedback] = useState([])
  const [posts, setPosts] = useState([])

  const [usersSearch, setUsersSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [viewerUri, setViewerUri] = useState(null)

  const loadStats = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_stats')
    if (error) throw error
    setStats(data || null)
  }, [])

  const loadUsers = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_users', { p_search: '', p_limit: 100, p_offset: 0 })
    if (error) throw error
    setUsers(data || [])
  }, [])

  const loadFeedback = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_feedback', { p_status: '', p_limit: 100 })
    if (error) throw error
    const list = data || []
    if (!list.length) { setFeedback([]); return }

    const ids = [...new Set(list.map(f => f.user_id).filter(Boolean))]
    const { data: profiles } = ids.length
      ? await supabase
          .from('profiles')
          .select('id, username, avatar_url, full_name')
          .in('id', ids)
      : { data: [] }

    const map = new Map((profiles || []).map(p => [p.id, p]))
    setFeedback(list.map(f => ({ ...f, author: map.get(f.user_id) || null })))
  }, [])

  const loadPosts = useCallback(async () => {
    const { data, error } = await supabase
      .from('posts')
      .select(POST_FIELDS)
      .order('created_at', { ascending: false })
      .limit(50)
    if (error) throw error
    setPosts(data || [])
  }, [])

  const loadReports = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_reports', { p_status: 'open', p_limit: 50 })
    if (error) throw error
    const list = data || []
    if (!list.length) { setReports([]); return }

    const idsOf = (type) => list.filter(r => r.target_type === type).map(r => r.target_id)
    const postIds    = idsOf('post')
    const commentIds = idsOf('comment')
    const storyIds   = idsOf('story')
    const userIds    = idsOf('user')

    const [
      pRes, cRes, storyRows, uRes,
    ] = await Promise.all([
      postIds.length
        ? supabase.from('posts').select(POST_FIELDS).in('id', postIds)
        : Promise.resolve({ data: [] }),
      commentIds.length
        ? supabase.from('comments').select(COMMENT_FIELDS).in('id', commentIds)
        : Promise.resolve({ data: [] }),
      storyIds.length ? fetchStoriesWithAuthors(storyIds) : Promise.resolve([]),
      userIds.length
        ? supabase.from('profiles')
            .select('id, username, avatar_url, full_name')
            .in('id', userIds)
        : Promise.resolve({ data: [] }),
    ])

    const pMap = new Map((pRes.data || []).map(x => [x.id, x]))
    const cMap = new Map((cRes.data || []).map(x => [x.id, x]))
    const sMap = new Map((storyRows || []).map(x => [x.id, x]))
    const uMap = new Map((uRes.data || []).map(x => [x.id, x]))

    setReports(list.map(r => ({
      ...r,
      target:
        r.target_type === 'post'    ? pMap.get(r.target_id) :
        r.target_type === 'comment' ? cMap.get(r.target_id) :
        r.target_type === 'story'   ? sMap.get(r.target_id) :
        r.target_type === 'user'    ? uMap.get(r.target_id) :
        null,
    })))
  }, [])

  const loadTab = useCallback(async () => {
    if (!admin) return
    setLoading(true)
    try {
      if (tab === 'overview') await loadStats()
      else if (tab === 'users') await loadUsers()
      else if (tab === 'reports') await loadReports()
      else if (tab === 'feedback') await loadFeedback()
      else if (tab === 'content') await loadPosts()
    } catch (e) {
      Alert.alert('Ошибка', humanizeError(e))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [tab, admin, loadStats, loadUsers, loadReports, loadFeedback, loadPosts])

  useEffect(() => { loadTab() }, [loadTab])

  const doAction = async (key, fn, onOk) => {
    setBusyId(key)
    try {
      const { error } = await fn()
      if (error) throw error
      onOk?.()
    } catch (e) {
      Alert.alert('Ошибка', humanizeError(e))
    } finally {
      setBusyId(null)
    }
  }

  const filteredUsers = useMemo(() => {
    const q = usersSearch.trim().toLowerCase()
    if (!q) return users
    return users.filter(u =>
      (u.username || '').toLowerCase().includes(q) ||
      (u.full_name || '').toLowerCase().includes(q)
    )
  }, [users, usersSearch])

  // ── действия с пользователями ──
  const toggleVerified = (u) => doAction(
    `verify:${u.id}`,
    () => supabase.rpc('admin_set_verified', { p_user: u.id, p_value: !u.is_verified }),
    () => setUsers(prev => prev.map(x => x.id === u.id ? { ...x, is_verified: !u.is_verified } : x))
  )

  const toggleAdmin = (u) => {
    Alert.alert(
      u.is_admin ? 'Снять права?' : 'Выдать права?',
      u.is_admin ? `Снять админ-права у @${u.username}` : `Сделать @${u.username} админом?`,
      [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Да', style: u.is_admin ? 'destructive' : 'default', onPress: () => doAction(
          `admin:${u.id}`,
          () => supabase.rpc('admin_set_admin', { p_user: u.id, p_value: !u.is_admin }),
          () => setUsers(prev => prev.map(x => x.id === u.id ? { ...x, is_admin: !u.is_admin } : x))
        )},
      ]
    )
  }

  const changeXp = (u) => {
    Alert.alert(`XP для @${u.username}`, undefined, [
      { text: 'Отмена', style: 'cancel' },
      { text: '+100', onPress: () => doAction(`xp:${u.id}`, () => supabase.rpc('admin_add_xp', { p_user: u.id, p_amount: 100 })) },
      { text: '−100', style: 'destructive', onPress: () => doAction(`xp:${u.id}`, () => supabase.rpc('admin_add_xp', { p_user: u.id, p_amount: -100 })) },
    ])
  }

  // ── модерация ──
  const removePost = (p) => {
    Alert.alert(
      'Удалить пост?',
      (p.content || 'Без текста').slice(0, 100),
      [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Удалить', style: 'destructive', onPress: () => doAction(
          `post:${p.id}`,
          () => supabase.rpc('admin_delete_post', { p_post: p.id }),
          () => {
            setPosts(prev => prev.filter(x => x.id !== p.id))
            setReports(prev => prev.filter(r => !(r.target_type === 'post' && r.target_id === p.id)))
          }
        )},
      ]
    )
  }

  const removeComment = (c) => {
    Alert.alert('Удалить комментарий?', (c.content || '').slice(0, 100), [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: () => doAction(
        `comment:${c.id}`,
        () => supabase.rpc('admin_delete_comment', { p_comment: c.id }),
        () => setReports(prev => prev.filter(r => !(r.target_type === 'comment' && r.target_id === c.id)))
      )},
    ])
  }

  const removeStory = (st) => {
    Alert.alert('Удалить историю?', st.title || '', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: () => doAction(
        `story:${st.id}`,
        () => supabase.rpc('admin_delete_story', { p_story: st.id }),
        () => setReports(prev => prev.filter(r => !(r.target_type === 'story' && r.target_id === st.id)))
      )},
    ])
  }

  const resolveReport = (r, status) => doAction(
    `rep:${r.id}`,
    () => supabase.rpc('admin_resolve_report', { p_id: r.id, p_status: status }),
    () => setReports(prev => prev.filter(x => x.id !== r.id))
  )

  const resolveFeedback = (f, status) => doAction(
    `fb:${f.id}`,
    () => supabase.rpc('admin_resolve_feedback', { p_id: f.id, p_status: status }),
    () => setFeedback(prev => prev.map(x => x.id === f.id ? { ...x, status } : x))
  )

  const restartHypeDrop = () => {
    Alert.alert('Hype Drop', 'Завершить текущее событие и запустить новое?', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Завершить', style: 'destructive', onPress: () => doAction(
        'hype',
        () => supabase.rpc('admin_hype_end_event'),
        () => Alert.alert('Готово', 'Новое событие запущено')
      )},
    ])
  }

  if (!admin) {
    return (
      <View style={[s.container, { paddingTop: insets.top }]}>
        <View style={s.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Админ-панель</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={s.center}>
          <Ionicons name="lock-closed-outline" size={48} color="#52525b" />
          <Text style={s.stateText}>Только для администраторов</Text>
        </View>
      </View>
    )
  }

  const renderOverview = () => (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={NEON} onRefresh={() => { setRefreshing(true); loadTab() }} />}
    >
      {loading && !stats ? <ActivityIndicator color={NEON} /> : (
        <>
          <View style={s.statsGrid}>
            <StatCard icon="people-outline"           label="Пользователи"   value={stats?.users} />
            <StatCard icon="documents-outline"        label="Посты"          value={stats?.posts} />
            <StatCard icon="albums-outline"           label="Истории"        value={stats?.stories} />
            <StatCard icon="chatbubbles-outline"      label="Сообщения"      value={stats?.messages} />
            <StatCard icon="chatbox-ellipses-outline" label="Комментарии"    value={stats?.comments} />
            <StatCard icon="flag-outline"             label="Открытых жалоб" value={stats?.reports_open} highlight={stats?.reports_open > 0} />
            <StatCard icon="bulb-outline"             label="Новых идей"     value={stats?.feedback_new} highlight={stats?.feedback_new > 0} />
          </View>

          <TouchableOpacity style={s.actionRow} onPress={restartHypeDrop} disabled={busyId === 'hype'}>
            <Ionicons name="flame-outline" size={20} color={NEON} />
            <Text style={s.actionRowText}>Перезапустить Hype Drop</Text>
            {busyId === 'hype' && <ActivityIndicator size="small" color={NEON} />}
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
  )

  const renderUsers = () => (
    <View style={{ flex: 1 }}>
      <View style={s.searchBox}>
        <Ionicons name="search" size={18} color="#71717a" />
        <TextInput
          style={s.searchInput}
          placeholder="Поиск по @username или имени"
          placeholderTextColor="#71717a"
          value={usersSearch}
          onChangeText={setUsersSearch}
          autoCapitalize="none"
        />
        {!!usersSearch && (
          <TouchableOpacity onPress={() => setUsersSearch('')}>
            <Ionicons name="close-circle" size={18} color="#71717a" />
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={filteredUsers}
        keyExtractor={u => u.id}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={NEON} onRefresh={() => { setRefreshing(true); loadTab() }} />}
        contentContainerStyle={{ padding: 16, gap: 8 }}
        ListEmptyComponent={loading ? <ActivityIndicator color={NEON} /> : <Text style={s.empty}>Никого не найдено</Text>}
        renderItem={({ item: u }) => (
          <View style={s.userRow}>
            <Avatar profile={u} size={40} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text style={s.username} numberOfLines={1}>@{u.username}</Text>
                {u.is_verified && <Ionicons name="checkmark-circle" size={14} color={NEON} />}
                {u.is_admin    && <Ionicons name="shield" size={14} color="#fbbf24" />}
              </View>
              <Text style={s.fullName} numberOfLines={1}>{u.full_name || '—'}</Text>
            </View>
            <View style={s.userActions}>
              <IconBtn
                icon={u.is_verified ? 'checkmark-circle' : 'checkmark-circle-outline'}
                color={u.is_verified ? NEON : '#71717a'}
                onPress={() => toggleVerified(u)}
                busy={busyId === `verify:${u.id}`}
              />
              <IconBtn
                icon={u.is_admin ? 'shield' : 'shield-outline'}
                color={u.is_admin ? '#fbbf24' : '#71717a'}
                onPress={() => toggleAdmin(u)}
                busy={busyId === `admin:${u.id}`}
              />
              <IconBtn
                icon="star-outline"
                color={NEON}
                onPress={() => changeXp(u)}
                busy={busyId === `xp:${u.id}`}
              />
            </View>
          </View>
        )}
      />
    </View>
  )

  const renderReports = () => (
    <FlatList
      data={reports}
      keyExtractor={r => r.id}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={NEON} onRefresh={() => { setRefreshing(true); loadTab() }} />}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      ListEmptyComponent={loading ? <ActivityIndicator color={NEON} /> : <Text style={s.empty}>Открытых жалоб нет</Text>}
      renderItem={({ item: r }) => (
        <View style={s.reportCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
            <Text style={s.reportType}>ЖАЛОБА · {r.target_type.toUpperCase()}</Text>
            <Text style={s.reportDate}>{formatDate(r.created_at)}</Text>
          </View>

          {!!r.reason && (
            <View style={s.reportReasonBox}>
              <Ionicons name="flag" size={14} color="#f59e0b" />
              <Text style={s.reportReason} numberOfLines={3}>{r.reason}</Text>
            </View>
          )}

          {r.target_type === 'post' && (
            r.target ? (
              <View style={s.targetBox}>
                <View style={s.targetHeader}>
                  <Avatar profile={r.target.author} size={28} />
                  <Text style={s.targetAuthor} numberOfLines={1}>@{r.target.author?.username || '—'}</Text>
                  <Text style={s.targetDate}>{formatDate(r.target.created_at)}</Text>
                </View>
                {!!r.target.content && <Text style={s.targetText}>{r.target.content}</Text>}
                {!!r.target.image_url && (
                  <TouchableOpacity onPress={() => setViewerUri(r.target.image_url)} activeOpacity={0.85}>
                    <Image source={{ uri: r.target.image_url }} style={s.targetImage} resizeMode="cover" />
                  </TouchableOpacity>
                )}
                <View style={s.targetStats}>
                  <View style={s.targetStatItem}>
                    <Ionicons name="heart-outline" size={14} color="#a1a1aa" />
                    <Text style={s.targetStatText}>{r.target.likes_count || 0}</Text>
                  </View>
                  <View style={s.targetStatItem}>
                    <Ionicons name="chatbubble-outline" size={14} color="#a1a1aa" />
                    <Text style={s.targetStatText}>{r.target.comments_count || 0}</Text>
                  </View>
                  <TouchableOpacity
                    style={s.targetOpenBtn}
                    onPress={() => navigation.navigate('Comments', { postId: r.target.id })}
                  >
                    <Text style={s.targetOpenText}>Открыть пост</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <Text style={s.targetGone}>Пост удалён</Text>
            )
          )}

          {r.target_type === 'comment' && (
            r.target ? (
              <View style={s.targetBox}>
                <View style={s.targetHeader}>
                  <Avatar profile={r.target.author} size={28} />
                  <Text style={s.targetAuthor} numberOfLines={1}>@{r.target.author?.username || '—'}</Text>
                  <Text style={s.targetDate}>{formatDate(r.target.created_at)}</Text>
                </View>
                <Text style={s.targetText}>{r.target.content}</Text>
              </View>
            ) : (
              <Text style={s.targetGone}>Комментарий удалён</Text>
            )
          )}

          {r.target_type === 'story' && (
            r.target ? (
              <View style={s.targetBox}>
                <View style={s.targetHeader}>
                  <Avatar profile={r.target.author} size={28} />
                  <Text style={s.targetAuthor} numberOfLines={1}>@{r.target.author?.username || '—'}</Text>
                  <Text style={s.targetDate}>{formatDate(r.target.created_at)}</Text>
                </View>
                <Text style={s.targetText}>История: {r.target.title || 'Без названия'}</Text>
                {!!r.target.cover_url && (
                  <TouchableOpacity onPress={() => setViewerUri(r.target.cover_url)}>
                    <Image source={{ uri: r.target.cover_url }} style={s.targetImage} resizeMode="cover" />
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <Text style={s.targetGone}>История удалена</Text>
            )
          )}

          {r.target_type === 'user' && (
            r.target ? (
              <View style={s.targetBox}>
                <View style={s.targetHeader}>
                  <Avatar profile={r.target} size={32} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={s.targetAuthor} numberOfLines={1}>@{r.target.username}</Text>
                    <Text style={s.targetSubAuthor} numberOfLines={1}>{r.target.full_name || '—'}</Text>
                  </View>
                </View>
              </View>
            ) : (
              <Text style={s.targetGone}>Пользователь не найден</Text>
            )
          )}

          {r.target_type === 'message' && (
            <Text style={s.targetGone}>ID сообщения: {r.target_id}</Text>
          )}

          <View style={s.reportActions}>
            {r.target && r.target_type === 'post' && (
              <TouchableOpacity
                style={[s.chip, s.chipDark]}
                onPress={() => removePost(r.target)}
                disabled={busyId === `post:${r.target.id}`}
              >
                <Ionicons name="trash-outline" size={14} color="#ef4444" />
                <Text style={[s.chipTextDark, { color: '#ef4444' }]}>Удалить пост</Text>
              </TouchableOpacity>
            )}
            {r.target && r.target_type === 'comment' && (
              <TouchableOpacity
                style={[s.chip, s.chipDark]}
                onPress={() => removeComment(r.target)}
                disabled={busyId === `comment:${r.target.id}`}
              >
                <Ionicons name="trash-outline" size={14} color="#ef4444" />
                <Text style={[s.chipTextDark, { color: '#ef4444' }]}>Удалить комм.</Text>
              </TouchableOpacity>
            )}
            {r.target && r.target_type === 'story' && (
              <TouchableOpacity
                style={[s.chip, s.chipDark]}
                onPress={() => removeStory(r.target)}
                disabled={busyId === `story:${r.target.id}`}
              >
                <Ionicons name="trash-outline" size={14} color="#ef4444" />
                <Text style={[s.chipTextDark, { color: '#ef4444' }]}>Удалить историю</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[s.chip, s.chipDanger]}
              onPress={() => resolveReport(r, 'resolved')}
              disabled={busyId === `rep:${r.id}`}
            >
              <Text style={s.chipText}>Решено</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.chip, s.chipMuted]}
              onPress={() => resolveReport(r, 'dismissed')}
              disabled={busyId === `rep:${r.id}`}
            >
              <Text style={[s.chipText, { color: '#fff' }]}>Отклонить</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    />
  )

  const renderFeedback = () => (
    <FlatList
      data={feedback}
      keyExtractor={f => f.id}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={NEON} onRefresh={() => { setRefreshing(true); loadTab() }} />}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      ListEmptyComponent={loading ? <ActivityIndicator color={NEON} /> : <Text style={s.empty}>Обращений пока нет</Text>}
      renderItem={({ item: f }) => (
        <View style={s.feedbackCard}>
          <View style={s.feedbackHeader}>
            <Avatar profile={f.author} size={28} />
            <Text style={s.feedbackAuthor} numberOfLines={1}>
              @{f.author?.username || '—'}
            </Text>
            <View style={[s.feedbackCat, FEEDBACK_CAT_COLOR[f.category]]}>
              <Text style={s.feedbackCatText}>{FEEDBACK_CAT_LABEL[f.category]}</Text>
            </View>
            <Text style={s.feedbackDate}>{formatDate(f.created_at)}</Text>
          </View>

          <Text style={s.feedbackText}>{f.content}</Text>

          {!!f.admin_reply && (
            <View style={s.feedbackReply}>
              <Text style={s.feedbackReplyLabel}>Ответ админа:</Text>
              <Text style={s.feedbackReplyText}>{f.admin_reply}</Text>
            </View>
          )}

          <View style={s.reportActions}>
            {f.status === 'new' && (
              <>
                <TouchableOpacity
                  style={[s.chip, s.chipDark]}
                  onPress={() => resolveFeedback(f, 'in_progress')}
                  disabled={busyId === `fb:${f.id}`}
                >
                  <Text style={[s.chipTextDark, { color: '#fbbf24' }]}>В работу</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.chip, s.chipDanger]}
                  onPress={() => resolveFeedback(f, 'resolved')}
                  disabled={busyId === `fb:${f.id}`}
                >
                  <Text style={s.chipText}>Решено</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.chip, s.chipMuted]}
                  onPress={() => resolveFeedback(f, 'rejected')}
                  disabled={busyId === `fb:${f.id}`}
                >
                  <Text style={[s.chipText, { color: '#fff' }]}>Отклонить</Text>
                </TouchableOpacity>
              </>
            )}
            {f.status === 'in_progress' && (
              <>
                <TouchableOpacity
                  style={[s.chip, s.chipDanger]}
                  onPress={() => resolveFeedback(f, 'resolved')}
                  disabled={busyId === `fb:${f.id}`}
                >
                  <Text style={s.chipText}>Решено</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.chip, s.chipMuted]}
                  onPress={() => resolveFeedback(f, 'rejected')}
                  disabled={busyId === `fb:${f.id}`}
                >
                  <Text style={[s.chipText, { color: '#fff' }]}>Отклонить</Text>
                </TouchableOpacity>
              </>
            )}
            {(f.status === 'resolved' || f.status === 'rejected') && (
              <View style={[s.chip, s.chipMuted]}>
                <Text style={[s.chipText, { color: FEEDBACK_STATUS_COLOR[f.status] }]}>
                  {FEEDBACK_STATUS_LABEL[f.status]}
                </Text>
              </View>
            )}
          </View>
        </View>
      )}
    />
  )

  const renderContent = () => (
    <FlatList
      data={posts}
      keyExtractor={p => p.id}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={NEON} onRefresh={() => { setRefreshing(true); loadTab() }} />}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      ListEmptyComponent={loading ? <ActivityIndicator color={NEON} /> : <Text style={s.empty}>Постов нет</Text>}
      renderItem={({ item: p }) => (
        <View style={s.postAdminCard}>
          <View style={s.postAdminHeader}>
            <Avatar profile={p.author} size={32} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={s.postAdminAuthor} numberOfLines={1}>@{p.author?.username || '—'}</Text>
              <Text style={s.postAdminName} numberOfLines={1}>{p.author?.full_name || '—'}</Text>
            </View>
            <Text style={s.postAdminDate}>{formatDate(p.created_at)}</Text>
            <TouchableOpacity onPress={() => removePost(p)} hitSlop={10} style={{ marginLeft: 8 }}>
              <Ionicons name="trash-outline" size={20} color="#ef4444" />
            </TouchableOpacity>
          </View>

          {!!p.content && <Text style={s.postAdminText}>{p.content}</Text>}

          {!!p.image_url && (
            <TouchableOpacity onPress={() => setViewerUri(p.image_url)} activeOpacity={0.85}>
              <Image source={{ uri: p.image_url }} style={s.postAdminImage} resizeMode="cover" />
            </TouchableOpacity>
          )}

          <View style={s.postAdminFooter}>
            <View style={s.targetStatItem}>
              <Ionicons name="heart-outline" size={14} color="#a1a1aa" />
              <Text style={s.targetStatText}>{p.likes_count || 0}</Text>
            </View>
            <View style={s.targetStatItem}>
              <Ionicons name="chatbubble-outline" size={14} color="#a1a1aa" />
              <Text style={s.targetStatText}>{p.comments_count || 0}</Text>
            </View>
            <TouchableOpacity
              style={{ marginLeft: 'auto' }}
              onPress={() => navigation.navigate('Comments', { postId: p.id })}
            >
              <Text style={s.postAdminOpen}>Открыть комментарии →</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    />
  )

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Админ-панель</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={s.tabs}>
        {TABS.map(t => (
          <TouchableOpacity
            key={t.key}
            style={[s.tabBtn, tab === t.key && s.tabBtnActive]}
            onPress={() => setTab(t.key)}
            activeOpacity={0.8}
          >
            <Ionicons name={t.icon} size={16} color={tab === t.key ? '#000' : '#a1a1aa'} />
            <Text style={[s.tabLabel, tab === t.key && { color: '#000' }]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'overview' && renderOverview()}
      {tab === 'users'    && renderUsers()}
      {tab === 'reports'  && renderReports()}
      {tab === 'feedback' && renderFeedback()}
      {tab === 'content'  && renderContent()}

      <ImageViewer visible={!!viewerUri} uri={viewerUri || ''} onClose={() => setViewerUri(null)} />
    </View>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  stateText: { color: '#a1a1aa', marginTop: 12, fontSize: 15 },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#18181b',
  },
  backBtn: { padding: 8, marginLeft: -8 },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },

  tabs: { flexDirection: 'row', padding: 12, gap: 6 },
  tabBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    paddingVertical: 10, borderRadius: 12, backgroundColor: '#18181b',
    borderWidth: 1, borderColor: '#27272a',
  },
  tabBtnActive: { backgroundColor: NEON, borderColor: NEON },
  tabLabel: { color: '#a1a1aa', fontWeight: '700', fontSize: 11 },

  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: {
    width: '48%', backgroundColor: '#111113', borderRadius: 16,
    padding: 14, borderWidth: 1, borderColor: '#27272a', gap: 4,
  },
  statValue: { color: '#fff', fontSize: 24, fontWeight: '900' },
  statLabel: { color: '#a1a1aa', fontSize: 12 },

  actionRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: '#111113', padding: 14, borderRadius: 12,
    borderWidth: 1, borderColor: '#27272a',
  },
  actionRowText: { color: '#fff', fontWeight: '600', flex: 1 },

  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#18181b', marginHorizontal: 16, marginTop: 12,
    borderRadius: 12, paddingHorizontal: 12,
    borderWidth: 1, borderColor: '#27272a',
  },
  searchInput: { flex: 1, color: '#fff', fontSize: 15, paddingVertical: 10 },

  userRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#111113', borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: '#27272a',
  },
  username: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  fullName: { color: '#a1a1aa', fontSize: 12, marginTop: 2 },
  userActions: { flexDirection: 'row', gap: 6 },
  iconBtn: { padding: 6 },

  reportCard: {
    backgroundColor: '#111113', borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: '#27272a', gap: 10,
  },
  reportType: { color: NEON, fontWeight: '800', fontSize: 11, letterSpacing: 0.5 },
  reportDate: { color: '#71717a', fontSize: 11 },
  reportReasonBox: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    backgroundColor: 'rgba(245, 158, 11, 0.08)', padding: 10,
    borderRadius: 10, borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  reportReason: { color: '#fbbf24', fontSize: 13, flex: 1, fontWeight: '600' },

  targetBox: {
    backgroundColor: '#18181b', borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: '#27272a', gap: 8,
  },
  targetHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  targetAuthor: { color: '#fff', fontWeight: 'bold', fontSize: 13, flex: 1 },
  targetSubAuthor: { color: '#a1a1aa', fontSize: 11, marginTop: 1 },
  targetDate: { color: '#71717a', fontSize: 11 },
  targetText: { color: '#e4e4e7', fontSize: 14, lineHeight: 20 },
  targetImage: { width: '100%', height: 200, borderRadius: 10, backgroundColor: '#111' },
  targetGone: { color: '#71717a', fontSize: 13, fontStyle: 'italic' },
  targetStats: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 4 },
  targetStatItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  targetStatText: { color: '#a1a1aa', fontSize: 12, fontWeight: '600' },
  targetOpenBtn: { marginLeft: 'auto' },
  targetOpenText: { color: NEON, fontSize: 12, fontWeight: '700' },

  reportActions: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4,
  },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12,
  },
  chipDanger: { backgroundColor: NEON },
  chipMuted: { backgroundColor: '#27272a' },
  chipDark: { backgroundColor: '#18181b', borderWidth: 1, borderColor: '#3f3f46' },
  chipText: { color: '#000', fontWeight: '700', fontSize: 13 },
  chipTextDark: { color: '#fff', fontWeight: '700', fontSize: 13 },

  // ── Обратная связь (идеи) ──
  feedbackCard: {
    backgroundColor: '#111113', borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: '#27272a', gap: 10,
  },
  feedbackHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  feedbackAuthor: { color: '#fff', fontWeight: 'bold', fontSize: 13, flex: 1 },
  feedbackCat: {
    paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 8, borderWidth: 1,
  },
  feedbackCatText: { color: '#e4e4e7', fontSize: 10, fontWeight: '700' },
  feedbackDate: { color: '#71717a', fontSize: 11, marginLeft: 4 },
  feedbackText: { color: '#e4e4e7', fontSize: 14, lineHeight: 20 },
  feedbackReply: {
    backgroundColor: 'rgba(163, 230, 53, 0.08)',
    borderRadius: 10, padding: 10,
    borderWidth: 1, borderColor: 'rgba(163, 230, 53, 0.3)',
    gap: 4,
  },
  feedbackReplyLabel: { color: NEON, fontSize: 11, fontWeight: '700' },
  feedbackReplyText: { color: '#e4e4e7', fontSize: 13, lineHeight: 19 },

  postAdminCard: {
    backgroundColor: '#111113', borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: '#27272a', gap: 10,
  },
  postAdminHeader: { flexDirection: 'row', alignItems: 'center' },
  postAdminAuthor: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  postAdminName: { color: '#a1a1aa', fontSize: 12, marginTop: 1 },
  postAdminDate: { color: '#71717a', fontSize: 11, marginLeft: 8 },
  postAdminText: { color: '#e4e4e7', fontSize: 14, lineHeight: 21 },
  postAdminImage: { width: '100%', height: 220, borderRadius: 12, backgroundColor: '#18181b' },
  postAdminFooter: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 2 },
  postAdminOpen: { color: NEON, fontSize: 12, fontWeight: '700' },

  empty: { color: '#71717a', textAlign: 'center', marginTop: 40, fontSize: 15 },
})