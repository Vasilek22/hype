import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  View, Text, FlatList, Image, TouchableOpacity, TextInput, Modal, StyleSheet,
  ActivityIndicator, Alert, RefreshControl,
} from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { VideoView, useVideoPlayer } from 'expo-video'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

const DAY = 24 * 3600 * 1000
const pad = (n) => String(n).padStart(2, '0')
const fmt = (ms) => {
  const t = Math.max(0, Math.floor(ms / 1000))
  return `${pad(Math.floor(t / 3600))}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`
}
const score = (e) => e.fire_count - e.dislike_count
const nameOf = (p) => p?.username || 'Игрок'

// ───────── Таймер до победы ─────────
function Countdown({ until, onExpire, style }) {
  const [now, setNow] = useState(Date.now())
  const cb = useRef(onExpire)
  const last = useRef(0)
  cb.current = onExpire

  useEffect(() => {
    const t = setInterval(() => {
      const n = Date.now()
      setNow(n)
      // время вышло → просим сервер закрыть событие (повторяем, пока не закроется)
      if (n >= until && n - last.current > 5000) { last.current = n; cb.current?.() }
    }, 1000)
    return () => clearInterval(t)
  }, [until])

  return <Text style={style}>{fmt(until - now)}</Text>
}

// ───────── Фото / видео ─────────
function Media({ url, type, style }) {
  const player = useVideoPlayer(type === 'video' ? url : null)
  if (type === 'video') {
    return <VideoView player={player} style={style} contentFit="cover" nativeControls />
  }
  return <Image source={{ uri: url }} style={style} />
}

function Avatar({ profile, size = 28 }) {
  return profile?.avatar_url
    ? <Image source={{ uri: profile.avatar_url }} style={{ width: size, height: size, borderRadius: size / 2 }} />
    : <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#27272a', justifyContent: 'center', alignItems: 'center' }}>
        <Ionicons name="person" size={size * 0.55} color="#71717a" />
      </View>
}

// ───────── Карточка работы ─────────
function EntryCard({ item, rank, isLeader, mine, myVote, profile, onVote, onDelete }) {
  const VoteBtn = ({ value, emoji, count }) => {
    const active = myVote === value
    return (
      <TouchableOpacity
        style={[s.voteBtn, active && (value === 1 ? s.voteFire : s.voteDown), mine && { opacity: 0.5 }]}
        onPress={() => onVote(item, value)}
        disabled={mine}
      >
        <Text style={s.voteEmoji}>{emoji}</Text>
        <Text style={[s.voteCount, active && { color: '#000' }]}>{count}</Text>
      </TouchableOpacity>
    )
  }

  return (
    <View style={[s.card, isLeader && s.cardLeader]}>
      <View style={s.cardHead}>
        <Text style={s.rank}>{isLeader ? '👑' : `#${rank}`}</Text>
        <Avatar profile={profile} />
        <Text style={s.author} numberOfLines={1}>{nameOf(profile)}{mine ? ' (вы)' : ''}</Text>
        {mine && (
          <TouchableOpacity onPress={() => onDelete(item)} hitSlop={10}>
            <Ionicons name="trash-outline" size={20} color="#71717a" />
          </TouchableOpacity>
        )}
      </View>

      <Media url={item.media_url} type={item.media_type} style={s.media} />
      {!!item.caption && <Text style={s.caption}>{item.caption}</Text>}

      <View style={s.votes}>
        <VoteBtn value={1} emoji="🔥" count={item.fire_count} />
        <VoteBtn value={-1} emoji="👎" count={item.dislike_count} />
        <Text style={s.score}>{score(item) > 0 ? '+' : ''}{score(item)}</Text>
      </View>
    </View>
  )
}

// ───────── Публикация работы ─────────
function SubmitModal({ visible, userId, theme, onClose, onDone }) {
  const insets = useSafeAreaInsets()
  const [media, setMedia] = useState(null)
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { if (visible) { setMedia(null); setCaption('') } }, [visible])

  const pick = async (camera) => {
    const perm = camera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (perm.status !== 'granted') return Alert.alert('Нет доступа', 'Разрешите доступ в настройках.')
    const opts = { mediaTypes: ['images', 'videos'], videoMaxDuration: 60, quality: 0.8 }
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts)
    if (!res.canceled) setMedia(res.assets[0])
  }

  // 👇 ЕДИНСТВЕННОЕ, ЧТО МЕНЯЕТСЯ: расширение и MIME берутся из asset.fileName / asset.mimeType
  const upload = async (asset) => {
    const isVideo = asset.type === 'video' || (asset.mimeType || '').startsWith('video')

    // 1. Определяем расширение: fileName → mimeType → fallback
    const mime = asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg')
    const nameExt = (asset.fileName || '').split('.').pop()?.toLowerCase()
    const mimeExt = (mime.split('/')[1] || '').toLowerCase().replace('jpeg', 'jpg')
    const safeExt = (nameExt && /^[a-z0-9]{2,5}$/.test(nameExt) ? nameExt : null)
      || (mimeExt && /^[a-z0-9]{2,5}$/.test(mimeExt) ? mimeExt : null)
      || (isVideo ? 'mp4' : 'jpg')

    const path = `${userId}/${Date.now()}.${safeExt}`

    // 2. Читаем файл (на web — blob:, на iOS/Android — file://)
    const res = await fetch(asset.uri)
    const blob = await res.blob()

    // 3. Загружаем
    const { error } = await supabase.storage
      .from('drops')
      .upload(path, blob, { contentType: mime, upsert: false })

    if (error) {
      console.warn('drops upload error:', error.message, '| path:', path, '| mime:', mime)
      throw error
    }

    return supabase.storage.from('drops').getPublicUrl(path).data.publicUrl
  }

  const submit = async () => {
    if (!media) return Alert.alert('Ошибка', 'Выберите фото или видео.')
    setBusy(true)
    try {
      const url = await upload(media)
      const { error } = await supabase.rpc('hype_submit', {
        p_url: url,
        p_type: media.type === 'video' ? 'video' : 'photo',
        p_caption: caption.trim() || null,
      })
      if (error) {
        return Alert.alert('Ошибка', error.code === '23505'
          ? 'Вы уже участвуете в этом событии.' : 'Не удалось опубликовать.')
      }
      onDone()
      onClose()
    } catch (e) {
      console.warn('submit error:', e)
      Alert.alert('Ошибка', 'Не удалось загрузить файл. Попробуйте ещё раз.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={[s.sheet, { paddingBottom: insets.bottom + 20 }]}>
          <View style={s.sheetHeader}>
            <Text style={s.sheetTitle} numberOfLines={1}>{theme}</Text>
            <TouchableOpacity onPress={onClose}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity>
          </View>

          {media ? (
            <View style={s.preview}>
              {media.type === 'video'
                ? <><Ionicons name="checkmark-circle" size={32} color="#a3e635" /><Text style={s.pickText}>Видео готово</Text></>
                : <Image source={{ uri: media.uri }} style={s.previewImg} />}
              <TouchableOpacity onPress={() => setMedia(null)}><Text style={s.link}>Заменить</Text></TouchableOpacity>
            </View>
          ) : (
            <View style={s.actionRow}>
              <TouchableOpacity style={s.actionBtn} onPress={() => pick(false)}>
                <Ionicons name="images-outline" size={28} color="#a3e635" />
                <Text style={s.pickText}>Галерея</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.actionBtn} onPress={() => pick(true)}>
                <Ionicons name="camera-outline" size={28} color="#a3e635" />
                <Text style={s.pickText}>Снять</Text>
              </TouchableOpacity>
            </View>
          )}

          <TextInput style={s.input} placeholder="Подпись (необязательно)" placeholderTextColor="#71717a"
            value={caption} onChangeText={setCaption} maxLength={120} />

          <TouchableOpacity style={s.saveBtn} onPress={submit} disabled={busy}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={s.saveText}>Опубликовать</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  )
}

// ───────── Карточка архива ─────────
function ArchiveCard({ ev, entry, profile }) {
  return (
    <View style={s.card}>
      {entry?.media_type === 'photo' && <Image source={{ uri: entry.media_url }} style={s.archiveImg} />}
      <View style={{ padding: 16, gap: 4 }}>
        <Text style={s.archiveDate}>{new Date(ev.finished_at).toLocaleDateString('ru-RU')}</Text>
        <Text style={s.cardTitle}>{ev.theme}</Text>
        <View style={s.cardHead}>
          <Text style={s.rank}>👑</Text>
          <Avatar profile={profile} />
          <Text style={s.author}>{nameOf(profile)}</Text>
          <Text style={s.score}>+{ev.final_score ?? 0}</Text>
        </View>
        <Text style={s.prize}>🏆 {ev.prize} · +{ev.xp_reward} XP</Text>
      </View>
    </View>
  )
}

// ───────── Экран ─────────
export default function HypeDropScreen() {
  const { session } = useAuth()
  const userId = session?.user?.id

  const [tab, setTab] = useState('today')
  const [ev, setEv] = useState(null)
  const [entries, setEntries] = useState([])
  const [myVotes, setMyVotes] = useState({})
  const [profiles, setProfiles] = useState({})
  const [archive, setArchive] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const timer = useRef(null)

  const addProfiles = async (ids) => {
    const uniq = [...new Set(ids.filter(Boolean))]
    if (!uniq.length) return
    const { data } = await supabase.from('profiles').select('id, username, avatar_url').in('id', uniq)
    if (data) setProfiles((p) => ({ ...p, ...Object.fromEntries(data.map((x) => [x.id, x])) }))
  }

  const load = useCallback(async (check = false) => {
    try {
      if (check) await supabase.rpc('hype_check_event')
      const { data: event } = await supabase.from('hype_events').select('*').eq('status', 'active').maybeSingle()
      setEv(event)
      if (!event) { setEntries([]); return }

      const { data: rows } = await supabase.from('hype_entries').select('*').eq('event_id', event.id)
      const list = rows || []
      setEntries(list)

      if (list.length) {
        const { data: votes } = await supabase.from('hype_votes').select('entry_id, value')
          .in('entry_id', list.map((e) => e.id))
        setMyVotes(Object.fromEntries((votes || []).map((v) => [v.entry_id, v.value])))
      } else setMyVotes({})

      await addProfiles(list.map((e) => e.user_id))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  const loadArchive = useCallback(async () => {
    const { data: evs } = await supabase.from('hype_events').select('*')
      .eq('status', 'finished').order('finished_at', { ascending: false }).limit(30)
    if (!evs) return
    const ids = evs.map((e) => e.winner_entry_id).filter(Boolean)
    const { data: wins } = ids.length
      ? await supabase.from('hype_entries').select('id, media_url, media_type').in('id', ids)
      : { data: [] }
    const byId = Object.fromEntries((wins || []).map((w) => [w.id, w]))
    setArchive(evs.map((e) => ({ ev: e, entry: byId[e.winner_entry_id] })))
    await addProfiles(evs.map((e) => e.winner_user_id))
  }, [])

  // первая загрузка + проверка таймера на сервере
  useEffect(() => { load(true) }, [load])
  useEffect(() => { if (tab === 'archive') loadArchive() }, [tab, loadArchive])

  // рейтинг в реальном времени
  useEffect(() => {
    const schedule = () => {
      clearTimeout(timer.current)
      timer.current = setTimeout(() => load(false), 300)
    }
    const ch = supabase.channel('hype-drop')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hype_entries' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hype_events' }, schedule)
      .subscribe()
    return () => { clearTimeout(timer.current); supabase.removeChannel(ch) }
  }, [load])

  const ranked = useMemo(() => [...entries].sort((a, b) =>
    score(b) - score(a)
    || (b.id === ev?.leader_entry_id) - (a.id === ev?.leader_entry_id)
    || new Date(a.created_at) - new Date(b.created_at)), [entries, ev])

  const myEntry = entries.find((e) => e.user_id === userId)
  const leaderEntry = entries.find((e) => e.id === ev?.leader_entry_id)

  // 🔥 / 👎 (повторный тап снимает голос)
  const vote = async (item, value) => {
    const cur = myVotes[item.id] || 0
    const next = cur === value ? 0 : value
    setMyVotes((m) => ({ ...m, [item.id]: next }))
    setEntries((list) => list.map((e) => e.id !== item.id ? e : {
      ...e,
      fire_count: e.fire_count + (next === 1) - (cur === 1),
      dislike_count: e.dislike_count + (next === -1) - (cur === -1),
    }))
    const { error } = await supabase.rpc('hype_vote', { p_entry: item.id, p_value: next })
    if (error) load(false)
  }

  const removeEntry = (item) => {
    Alert.alert('Удалить работу?', 'Вы сможете участвовать только в следующем событии.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: async () => { await supabase.rpc('hype_delete_entry', { p_entry: item.id }); load(false) } },
    ])
  }

  if (loading) return <View style={s.center}><ActivityIndicator color="#a3e635" size="large" /></View>

  const header = (
    <View style={{ gap: 12, marginBottom: 4 }}>
      {ev && (
        <View style={s.themeCard}>
          <Text style={s.themeLabel}>Тема дня</Text>
          <Text style={s.themeTitle}>{ev.theme}</Text>
          {!!ev.description && <Text style={s.themeDesc}>{ev.description}</Text>}
          <Text style={s.prize}>🏆 {ev.prize} · +{ev.xp_reward} XP за 24 часа на 1 месте</Text>
        </View>
      )}

      {ev && (
        <View style={s.leaderBox}>
          {leaderEntry && ev.leader_since ? (
            <>
              <Text style={s.leaderText}>👑 {nameOf(profiles[leaderEntry.user_id])} держит 1 место</Text>
              <Text style={s.leaderSub}>До победы</Text>
              <Countdown
                until={new Date(ev.leader_since).getTime() + DAY}
                onExpire={() => load(true)}
                style={s.timer}
              />
            </>
          ) : (
            <Text style={s.leaderText}>Лидера пока нет. Набери первые 🔥 и запусти таймер.</Text>
          )}
        </View>
      )}

      <View style={s.tabs}>
        {[['today', 'Сегодня'], ['archive', 'Архив']].map(([k, label]) => (
          <TouchableOpacity key={k} style={[s.tab, tab === k && s.tabOn]} onPress={() => setTab(k)}>
            <Text style={[s.tabText, tab === k && { color: '#000' }]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  )

  return (
    <View style={s.root}>
      {tab === 'today' ? (
        <FlatList
          data={ranked}
          keyExtractor={(e) => e.id}
          ListHeaderComponent={header}
          contentContainerStyle={{ padding: 16, paddingBottom: 110, gap: 16 }}
          refreshControl={<RefreshControl refreshing={refreshing} tintColor="#a3e635"
            onRefresh={() => { setRefreshing(true); load(true) }} />}
          ListEmptyComponent={<Text style={s.empty}>Пока никто не участвует. Будь первым!</Text>}
          renderItem={({ item, index }) => (
            <EntryCard
              item={item}
              rank={index + 1}
              isLeader={item.id === ev?.leader_entry_id}
              mine={item.user_id === userId}
              myVote={myVotes[item.id] || 0}
              profile={profiles[item.user_id]}
              onVote={vote}
              onDelete={removeEntry}
            />
          )}
        />
      ) : (
        <FlatList
          data={archive}
          keyExtractor={(a) => a.ev.id}
          ListHeaderComponent={header}
          contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 16 }}
          ListEmptyComponent={<Text style={s.empty}>Завершённых событий пока нет.</Text>}
          renderItem={({ item }) => (
            <ArchiveCard ev={item.ev} entry={item.entry} profile={profiles[item.ev.winner_user_id]} />
          )}
        />
      )}

      {tab === 'today' && ev && !myEntry && (
        <TouchableOpacity style={s.fab} onPress={() => setSubmitting(true)}>
          <Ionicons name="flame" size={20} color="#000" />
          <Text style={s.fabText}>Участвовать</Text>
        </TouchableOpacity>
      )}

      <SubmitModal
        visible={submitting}
        userId={userId}
        theme={ev?.theme}
        onClose={() => setSubmitting(false)}
        onDone={() => load(false)}
      />
    </View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#09090b' },
  center: { flex: 1, backgroundColor: '#09090b', justifyContent: 'center', alignItems: 'center' },
  empty: { color: '#71717a', textAlign: 'center', marginTop: 40, fontSize: 15 },

  themeCard: { backgroundColor: '#18181b', borderRadius: 20, padding: 18, borderWidth: 1, borderColor: '#27272a', gap: 4 },
  themeLabel: { color: '#a1a1aa', fontSize: 13 },
  themeTitle: { color: '#fff', fontSize: 24, fontWeight: '900' },
  themeDesc: { color: '#d4d4d8', fontSize: 15 },
  prize: { color: '#a3e635', fontSize: 13, fontWeight: '600', marginTop: 6 },

  leaderBox: { backgroundColor: 'rgba(163,230,53,0.08)', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: 'rgba(163,230,53,0.35)', alignItems: 'center', gap: 2 },
  leaderText: { color: '#fff', fontSize: 15, fontWeight: '600', textAlign: 'center' },
  leaderSub: { color: '#a1a1aa', fontSize: 12, marginTop: 4 },
  timer: { color: '#a3e635', fontSize: 34, fontWeight: '900', fontVariant: ['tabular-nums'] },

  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 12, backgroundColor: '#18181b', alignItems: 'center', borderWidth: 1, borderColor: '#27272a' },
  tabOn: { backgroundColor: '#a3e635', borderColor: '#a3e635' },
  tabText: { color: '#fff', fontWeight: '700' },

  card: { backgroundColor: '#18181b', borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: '#27272a' },
  cardLeader: { borderColor: '#a3e635', borderWidth: 2 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  cardTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  rank: { color: '#a3e635', fontWeight: '900', fontSize: 16, minWidth: 28 },
  author: { color: '#fff', fontWeight: '600', flex: 1 },
  media: { width: '100%', aspectRatio: 1, backgroundColor: '#000' },
  caption: { color: '#d4d4d8', paddingHorizontal: 14, paddingTop: 10 },
  votes: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  voteBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#3f3f46' },
  voteFire: { backgroundColor: '#a3e635', borderColor: '#a3e635' },
  voteDown: { backgroundColor: '#a1a1aa', borderColor: '#a1a1aa' },
  voteEmoji: { fontSize: 16 },
  voteCount: { color: '#fff', fontWeight: 'bold' },
  score: { marginLeft: 'auto', color: '#a3e635', fontWeight: '900', fontSize: 18 },

  archiveImg: { width: '100%', height: 200 },
  archiveDate: { color: '#71717a', fontSize: 12 },

  fab: {
    position: 'absolute', alignSelf: 'center', bottom: 24, flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#a3e635', paddingHorizontal: 24, paddingVertical: 14, borderRadius: 30,
  },
  fabText: { color: '#000', fontWeight: 'bold', fontSize: 16 },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#09090b', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, borderTopWidth: 1, borderColor: '#27272a' },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  sheetTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold', flex: 1, marginRight: 12 },
  actionRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  actionBtn: { flex: 1, backgroundColor: '#18181b', borderRadius: 16, paddingVertical: 22, alignItems: 'center', borderWidth: 1, borderColor: '#27272a', gap: 8 },
  pickText: { color: '#fff', fontWeight: '600' },
  preview: { backgroundColor: '#18181b', borderRadius: 16, padding: 14, alignItems: 'center', gap: 8, marginBottom: 16, borderWidth: 1, borderColor: 'rgba(163,230,53,0.4)' },
  previewImg: { width: '100%', height: 180, borderRadius: 12 },
  link: { color: '#a3e635', fontWeight: 'bold' },
  input: { backgroundColor: '#18181b', color: '#fff', borderRadius: 12, padding: 14, fontSize: 16, marginBottom: 16, borderWidth: 1, borderColor: '#27272a' },
  saveBtn: { backgroundColor: '#a3e635', padding: 16, borderRadius: 12, alignItems: 'center' },
  saveText: { color: '#000', fontWeight: 'bold', fontSize: 16 },
})