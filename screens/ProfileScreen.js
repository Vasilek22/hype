import { useState, useEffect, useCallback, useMemo, useRef, memo } from 'react'
import {
  View, Text, Image, FlatList, ScrollView, StyleSheet, TouchableOpacity,
  ActivityIndicator, RefreshControl, Alert, Modal, Linking, useWindowDimensions,
  TextInput, KeyboardAvoidingView, Platform, Keyboard,
} from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons, MaterialCommunityIcons, FontAwesome5 } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import * as ImagePicker from 'expo-image-picker'
import { supabase } from '../lib/supabase'
import { uploadImage } from '../lib/uploadImage'
import { useAuth } from '../contexts/AuthContext'
import { useBlock } from '../hooks/useBlock'
import { useFollow } from '../hooks/useFollow'
import { useStories } from '../hooks/useStories'
import { useStreak, activeStreak } from '../hooks/useStreak'
import { formatDayLabel, humanizeError, isUuid } from '../lib/utils'
import { formatCount } from '../lib/format'
import { getLevelInfo } from '../lib/levels'
import ImageViewer from '../components/ImageViewer'
import StoryViewer from '../components/StoryViewer'
import StoryEditorModal from '../components/StoryEditorModal'
import HypeAvatar, { Seal } from '../components/HypeAvatar'
import ConfirmModal from '../components/ConfirmModal'

import logoImage from '../components/logo.png'

const PAGE = 18
const STALE_MS = 30000
const COLS = 3
const GAP = 6
const PAD = 12
const TILE_RATIO = 1.45
const AVATAR = 100
const POST_COLS = 'id, content, image_url, created_at, comments_count, likes_count, author_id'
const NEON = '#a3e635'
const EMPTY_DELETE = { visible: false, type: null, item: null }
const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/

const daysWord = (n) => {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return 'день'
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return 'дня'
  return 'дней'
}

const formatXp = (xp) => {
  const n = Number(xp) || 0
  if (n < 1000) return String(n)
  return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`
}

const cleanHandle = (v) =>
  String(v || '').trim().replace(/^https?:\/\/(www\.)?(t\.me|vk\.com)\//i, '').replace(/^@/, '').replace(/\/$/, '')

async function attachLiked(list, myId) {
  if (!list.length || !myId) return list
  const { data } = await supabase.from('likes').select('post_id').eq('user_id', myId).in('post_id', list.map((p) => p.id))
  if (!data) return list
  const liked = new Set(data.map((l) => l.post_id))
  return list.map((p) => ({ ...p, is_liked: liked.has(p.id) }))
}

const statText = (v) => (v == null ? '–' : formatCount(v))

const ProfileNavHeader = ({ insets, isOwnProfile, navigation, isAdmin, onOpenSettings }) => {
  return (
    <View style={[s.navHeader, { paddingTop: insets.top + 10 }]}>
      <View style={s.logoWrap}>
        <Image source={logoImage} style={s.logoImage} resizeMode="contain" />
      </View>
      <View style={s.navActions}>
        {isAdmin && isOwnProfile && (
          <TouchableOpacity style={s.navBtn} onPress={() => navigation.navigate('Admin')}>
            <Ionicons name="shield-checkmark-outline" size={22} color="#a3e635" />
          </TouchableOpacity>
        )}
        <TouchableOpacity style={s.navBtn}>
          <Ionicons name="qr-code-outline" size={22} color="#fff" />
        </TouchableOpacity>
        {isOwnProfile ? (
          <TouchableOpacity style={s.navBtn} onPress={onOpenSettings}>
            <Ionicons name="settings-outline" size={22} color="#fff" />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={s.navBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={22} color="#fff" />
          </TouchableOpacity>
        )}
      </View>
    </View>
  )
}

const Stat = memo(function Stat({ value, label, onPress }) {
  const Wrapper = onPress ? TouchableOpacity : View
  return (
    <Wrapper style={s.stat} onPress={onPress} activeOpacity={0.7}>
      <Text style={s.statValue}>{statText(value)}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </Wrapper>
  )
})

const TabPill = memo(function TabPill({ tab, active, onPress }) {
  return (
    <TouchableOpacity style={[s.tabPill, active && s.tabPillActive]} onPress={() => onPress(tab.key)} activeOpacity={0.8}>
      <Ionicons name={tab.icon} size={17} color={active ? NEON : '#a1a1aa'} />
      <Text style={[s.tabText, active && s.tabTextActive]}>{tab.label}</Text>
    </TouchableOpacity>
  )
})

const StoryCircle = memo(function StoryCircle({ story, onPress, onLongPress, isOwn, avatarUrl, isViewed }) {
  return (
    <TouchableOpacity
      style={s.storyItem}
      activeOpacity={0.8}
      onPress={() => onPress(story)}
      onLongPress={isOwn ? () => onLongPress(story) : undefined}
      delayLongPress={350}
    >
      <View style={[s.storyRing, isViewed && s.storyRingViewed]}>
        {story.cover_url ? (
          <Image source={{ uri: story.cover_url }} style={s.storyImg} />
        ) : avatarUrl ? (
          <Image source={{ uri: avatarUrl }} style={s.storyImg} />
        ) : (
          <View style={[s.storyImg, s.storyImgEmpty]}>
            <Ionicons name="videocam" size={24} color={NEON} />
          </View>
        )}
      </View>
      <Text style={s.storyTitle} numberOfLines={1}>{story.title}</Text>
    </TouchableOpacity>
  )
})

const LinksCard = memo(function LinksCard({ telegram, vk, location }) {
  const tg = cleanHandle(telegram)
  const vkh = cleanHandle(vk)
  const open = (url) => Linking.openURL(url).catch(() => {})
  return (
    <View style={s.linksCard}>
      {!!tg && (
        <TouchableOpacity style={s.linkRow} onPress={() => open(`https://t.me/${tg}`)} activeOpacity={0.7}>
          <View style={s.linkIcon}><FontAwesome5 name="telegram-plane" size={16} color={NEON} /></View>
          <Text style={s.linkLabel} numberOfLines={1}>Telegram: <Text style={s.linkValue}>t.me/{tg}</Text></Text>
        </TouchableOpacity>
      )}
      {!!vkh && (
        <TouchableOpacity style={s.linkRow} onPress={() => open(`https://vk.com/${vkh}`)} activeOpacity={0.7}>
          <View style={s.linkIcon}><FontAwesome5 name="vk" size={15} color={NEON} /></View>
          <Text style={s.linkLabel} numberOfLines={1}>VK: <Text style={s.linkValue}>vk.com/{vkh}</Text></Text>
        </TouchableOpacity>
      )}
      {!!location && (
        <View style={s.linkRow}>
          <View style={s.linkIcon}><Ionicons name="location" size={17} color={NEON} /></View>
          <Text style={[s.linkLabel, s.linkMuted]} numberOfLines={1}>{location}</Text>
        </View>
      )}
    </View>
  )
})

const PostTile = memo(function PostTile({ item, width, height, onPress }) {
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={() => onPress(item)} style={[s.tile, { width, height }]}>
      {item.image_url ? (
        <Image source={{ uri: item.image_url }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <View style={s.textTile}>
          <Text style={s.textTileText} numberOfLines={7}>{item.content}</Text>
        </View>
      )}
      {!!item.location && (
        <View style={s.tileChip}>
          <Ionicons name="location" size={11} color="#fff" />
          <Text style={s.tileChipText} numberOfLines={1}>{item.location}</Text>
        </View>
      )}
      {!!item.is_pinned && (
        <View style={s.tilePin}><Ionicons name="pin" size={13} color="#fff" /></View>
      )}
      <View style={s.tileShade} pointerEvents="none" />
      <View style={s.tileBar}>
        <View style={s.tileStat}>
          <Ionicons name={item.is_liked ? 'heart' : 'heart-outline'} size={14} color={item.is_liked ? '#ef4444' : '#fff'} />
          <Text style={s.tileStatText}>{formatCount(item.likes_count)}</Text>
        </View>
        <View style={s.tileStat}>
          <Ionicons name="chatbubble-outline" size={13} color="#fff" />
          <Text style={s.tileStatText}>{formatCount(item.comments_count)}</Text>
        </View>
      </View>
    </TouchableOpacity>
  )
})

const StoryTile = memo(function StoryTile({ item, width, height, onPress }) {
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={() => onPress(item)} style={[s.tile, { width, height }]}>
      {item.cover_url ? (
        <Image source={{ uri: item.cover_url }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <View style={s.textTile}>
          <Ionicons name="videocam" size={28} color={NEON} />
        </View>
      )}
      <View style={s.tileCenter}>
        <View style={s.tilePlay}>
          <Ionicons name="play" size={16} color="#000" />
        </View>
      </View>
      <View style={s.tileShade} pointerEvents="none" />
      <View style={s.tileBar}>
        <Text style={s.tileStatText} numberOfLines={1}>{item.title}</Text>
      </View>
    </TouchableOpacity>
  )
})

const PostItem = memo(function PostItem({ item, isOwn, onDelete, onLike, onOpenImage, onOpenComments }) {
  return (
    <View style={s.postCard}>
      <View style={s.postTop}>
        <Text style={s.postDate}>{formatDayLabel(item.created_at)}</Text>
        {isOwn && (
          <TouchableOpacity onPress={() => onDelete(item)} hitSlop={10}>
            <Ionicons name="trash-outline" size={18} color="#71717a" />
          </TouchableOpacity>
        )}
      </View>
      {!!item.content && <Text style={s.postText}>{item.content}</Text>}
      {!!item.image_url && (
        <TouchableOpacity activeOpacity={0.85} onPress={() => onOpenImage(item.image_url)}>
          <Image source={{ uri: item.image_url }} style={s.postImage} />
        </TouchableOpacity>
      )}
      <View style={s.postFooter}>
        <TouchableOpacity style={s.actionBtn} onPress={() => onLike(item)}>
          <Ionicons name={item.is_liked ? 'heart' : 'heart-outline'} size={22} color={item.is_liked ? '#ef4444' : '#a1a1aa'} />
          <Text style={[s.actionText, item.is_liked && { color: '#ef4444' }]}>{item.likes_count || 0}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.actionBtn} onPress={() => onOpenComments(item.id)}>
          <Ionicons name="chatbubble-outline" size={20} color="#a1a1aa" />
          <Text style={s.actionText}>{item.comments_count || 0}</Text>
        </TouchableOpacity>
      </View>
    </View>
  )
})

export default function ProfileScreen({ route, navigation }) {
  const { user: currentUser, profile: currentProfile, signOut, refreshProfile } = useAuth()
  const myId = currentUser?.id
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()

  const targetId = route.params?.userId || myId
  const isOwnProfile = targetId === myId

  const { isBlocked, block, unblock } = useBlock(isOwnProfile ? null : targetId)
  const { isFollowing, isFollowingMe, busy: followBusy, follow, unfollow } = useFollow(isOwnProfile ? null : targetId)

  const {
    stories, viewedStoryIds, markAsViewed, busy: storyBusy, reload: reloadStories, addStory, updateStory, removeStory,
  } = useStories(targetId)

  const [otherProfile, setOtherProfile] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [posts, setPosts] = useState([])
  const [likedPosts, setLikedPosts] = useState([])
  const [likesLoading, setLikesLoading] = useState(false)
  const [likesLoaded, setLikesLoaded] = useState(false)
  const [stats, setStats] = useState({ posts: null, followers: null, following: null })

  const [total, setTotal] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(null)

  const [tab, setTab] = useState('posts')
  const [previewId, setPreviewId] = useState(null)
  const [viewerUri, setViewerUri] = useState(null)
  const [viewingIndex, setViewingIndex] = useState(null)
  const [editor, setEditor] = useState(null)
  const [deleteConfig, setDeleteConfig] = useState(EMPTY_DELETE)

  // Настройки профиля (модальное окно)
  const [settingsVisible, setSettingsVisible] = useState(false)
  const [savingSettings, setSavingSettings] = useState(false)
  const [kbHeight, setKbHeight] = useState(0)

  const [fFullName, setFFullName] = useState('')
  const [fUsername, setFUsername] = useState('')
  const [fBio, setFBio] = useState('')
  const [fTelegram, setFTelegram] = useState('')
  const [fVk, setFVk] = useState('')
  const [fLocation, setFLocation] = useState('')
  const [fAvatar, setFAvatar] = useState(null) // локальный uri или http-ссылка
  const [fCover, setFCover] = useState(null)

  const reqId = useRef(0)
  const lastLoad = useRef(Date.now())
  const postsLen = useRef(0)
  const loadingMoreRef = useRef(false)
  const pendingLikes = useRef(new Set())
  const deleteTimer = useRef(null)
  const chanId = useRef(Math.random().toString(36).slice(2)).current

  const profile = isOwnProfile ? currentProfile : (otherProfile?.id === targetId ? otherProfile : null)
  const levelInfo = getLevelInfo(profile?.xp || 0)

  const ownStreak = useStreak(isOwnProfile ? myId : null)
  const streak = isOwnProfile && ownStreak != null ? ownStreak : activeStreak(profile?.streak_count, profile?.streak_last_date)

  const tileW = Math.floor((width - PAD * 2 - GAP * (COLS - 1)) / COLS)
  const tileH = Math.round(tileW * TILE_RATIO)

  useEffect(() => { postsLen.current = posts.length }, [posts.length])
  useEffect(() => () => clearTimeout(deleteTimer.current), [])

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const subShow = Keyboard.addListener(showEvt, (e) => setKbHeight(e?.endCoordinates?.height || 250))
    const subHide = Keyboard.addListener(hideEvt, () => setKbHeight(0))
    return () => { subShow.remove(); subHide.remove() }
  }, [])

  useEffect(() => {
    setTab('posts'); setLikedPosts([]); setLikesLoaded(false)
    setPosts([]); setOtherProfile(null); setNotFound(false); setError(null)
    setStats({ posts: null, followers: null, following: null })
  }, [targetId])

  const openSettings = useCallback(() => {
    const p = currentProfile || {}
    setFFullName(p.full_name || '')
    setFUsername(p.username || '')
    setFBio(p.bio || '')
    setFTelegram(p.telegram || '')
    setFVk(p.vk || '')
    setFLocation(p.location || '')
    setFAvatar(p.avatar_url || null)
    setFCover(p.cover_url || null)
    setSettingsVisible(true)
  }, [currentProfile])

  const pickAvatar = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    })
    if (!res.canceled && res.assets?.[0]?.uri) {
      setFAvatar(res.assets[0].uri)
    }
  }

  const pickCover = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.8,
    })
    if (!res.canceled && res.assets?.[0]?.uri) {
      setFCover(res.assets[0].uri)
    }
  }

  // Username: только латиница, цифры, «_», без пробелов
  const onUsernameChange = (t) => {
    const clean = t.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20)
    setFUsername(clean)
  }

  const saveSettings = async () => {
    if (savingSettings || !myId) return

    const uname = fUsername.trim().toLowerCase()
    if (/\s/.test(fUsername)) {
      return Alert.alert('Проверьте данные', 'В username нельзя использовать пробелы.')
    }
    if (!USERNAME_RE.test(uname)) {
      return Alert.alert('Проверьте данные', 'Username: 3–20 символов, латиница, цифры и «_».')
    }

    setSavingSettings(true)
    try {
      // Проверка занятости username, если он изменился
      const oldUname = (currentProfile?.username || '').toLowerCase()
      if (uname !== oldUname) {
        const { data: taken, error: checkErr } = await supabase.rpc('is_username_taken', {
          p_username: uname,
        })
        if (!checkErr && taken === true) {
          setSavingSettings(false)
          return Alert.alert('Username занят', 'Этот username уже используется. Придумайте другой.')
        }
      }

      // Загрузка новых картинок, если выбраны локальные файлы
      let avatarUrl = currentProfile?.avatar_url || null
      let coverUrl = currentProfile?.cover_url || null

      if (fAvatar && !fAvatar.startsWith('http')) {
        avatarUrl = await uploadImage('avatars', fAvatar, myId)
      }
      if (fCover && !fCover.startsWith('http')) {
        coverUrl = await uploadImage('avatars', fCover, myId)
      }

      const { error: err } = await supabase
        .from('profiles')
        .update({
          full_name: fFullName.trim(),
          username: uname,
          bio: fBio.trim(),
          telegram: fTelegram.trim(),
          vk: fVk.trim(),
          location: fLocation.trim(),
          avatar_url: avatarUrl,
          cover_url: coverUrl,
        })
        .eq('id', myId)

      if (err) throw err
      await refreshProfile()
      setSettingsVisible(false)
    } catch (e) {
      Alert.alert('Ошибка сохранения', humanizeError(e))
    } finally {
      setSavingSettings(false)
    }
  }

  const loadStats = useCallback(async () => {
    if (!isUuid(targetId)) return
    const { data, error: err } = await supabase.rpc('get_profile_stats', { p_user: targetId })
    if (err) return
    const row = Array.isArray(data) ? data[0] : data
    if (row) {
      setStats({
        posts: Number(row.posts_count) || 0,
        followers: Number(row.followers_count) || 0,
        following: Number(row.following_count) || 0,
      })
    }
  }, [targetId])

  useEffect(() => {
    loadStats()
    if (!isUuid(targetId)) return
    const channel = supabase
      .channel(`stats:${targetId}:${chanId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'follows', filter: `following_id=eq.${targetId}` }, loadStats)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'follows', filter: `follower_id=eq.${targetId}` }, loadStats)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [targetId, loadStats, chanId])

  const loadFirst = useCallback(async (silent = false) => {
    if (!targetId) return
    const id = ++reqId.current
    if (!silent) setLoading(true)
    try {
      const [postsRes, profRes] = await Promise.all([
        supabase.from('posts').select(POST_COLS, { count: 'exact' }).eq('author_id', targetId).order('created_at', { ascending: false }).range(0, PAGE - 1),
        isOwnProfile ? Promise.resolve(null) : supabase.from('profiles').select('*').eq('id', targetId).maybeSingle(),
      ])
      if (id !== reqId.current) return
      if (profRes?.error) throw profRes.error
      if (postsRes.error) throw postsRes.error

      if (profRes) { setOtherProfile(profRes.data ?? null); setNotFound(!profRes.data) }
      const list = await attachLiked(postsRes.data || [], myId)
      if (id !== reqId.current) return

      setPosts(list); setTotal(postsRes.count ?? list.length); setHasMore(list.length === PAGE); setError(null); loadStats()
    } catch (e) {
      if (id === reqId.current) setError(humanizeError(e))
    } finally {
      if (id === reqId.current) { setLoading(false); setRefreshing(false); lastLoad.current = Date.now() }
    }
  }, [targetId, isOwnProfile, myId, loadStats])

  useEffect(() => { loadFirst() }, [loadFirst])
  useFocusEffect(useCallback(() => { if (Date.now() - lastLoad.current > STALE_MS) loadFirst(true) }, [loadFirst]))

  const loadMore = useCallback(async () => {
    if (tab !== 'posts') return
    if (loadingMoreRef.current || !hasMore || loading || refreshing) return
    loadingMoreRef.current = true; setLoadingMore(true)
    const id = reqId.current
    try {
      const from = postsLen.current
      const { data, error: err } = await supabase.from('posts').select(POST_COLS).eq('author_id', targetId).order('created_at', { ascending: false }).range(from, from + PAGE - 1)
      if (id !== reqId.current || err) return
      const newList = await attachLiked(data || [], myId)
      setPosts((prev) => { const seen = new Set(prev.map((p) => p.id)); return [...prev, ...newList.filter((p) => !seen.has(p.id))] })
      setHasMore(newList.length === PAGE)
    } finally { loadingMoreRef.current = false; setLoadingMore(false) }
  }, [tab, hasMore, loading, refreshing, targetId, myId])

  const loadLikes = useCallback(async () => {
    if (!isOwnProfile || !myId) return
    setLikesLoading(true)
    try {
      const { data, error: err } = await supabase.from('likes').select(`created_at, post:post_id(${POST_COLS})`).eq('user_id', myId).order('created_at', { ascending: false }).range(0, 59)
      if (err) throw err
      setLikedPosts((data || []).map((r) => r.post).filter(Boolean).map((p) => ({ ...p, is_liked: true })))
      setLikesLoaded(true)
    } catch (e) { Alert.alert('Ошибка', humanizeError(e)) } finally { setLikesLoading(false) }
  }, [isOwnProfile, myId])

  useEffect(() => { if (tab === 'likes' && !likesLoaded && !likesLoading) loadLikes() }, [tab, likesLoaded, likesLoading, loadLikes])

  const onRefresh = useCallback(() => {
    setRefreshing(true); loadFirst(true); reloadStories()
    if (isOwnProfile) { refreshProfile(); if (tab === 'likes') loadLikes() }
  }, [loadFirst, reloadStories, isOwnProfile, refreshProfile, tab, loadLikes])

  const patchPost = useCallback((id, fn) => {
    const apply = (list) => list.map((p) => (p.id === id ? fn(p) : p))
    setPosts(apply); setLikedPosts(apply)
  }, [])

  const toggleLike = useCallback(async (post) => {
    if (!myId || pendingLikes.current.has(post.id)) return
    pendingLikes.current.add(post.id)
    const wasLiked = !!post.is_liked
    const setLiked = (liked) => patchPost(post.id, (p) => ({ ...p, is_liked: liked, likes_count: Math.max(0, (p.likes_count || 0) + (liked ? 1 : -1)) }))
    setLiked(!wasLiked)
    let failure = null
    try {
      const { error: err } = wasLiked
        ? await supabase.from('likes').delete().eq('post_id', post.id).eq('user_id', myId)
        : await supabase.from('likes').insert({ post_id: post.id, user_id: myId })
      if (err && err.code !== '23505') failure = err
    } catch (e) { failure = e } finally { pendingLikes.current.delete(post.id) }
    if (failure) setLiked(wasLiked)
  }, [myId, patchPost])

  const askDelete = useCallback((type, item) => {
    setPreviewId(null)
    setViewingIndex(null)
    clearTimeout(deleteTimer.current)
    deleteTimer.current = setTimeout(() => setDeleteConfig({ visible: true, type, item }), 350)
  }, [])
  const deletePost = useCallback((post) => askDelete('post', post), [askDelete])
  const confirmDeleteStory = useCallback((story) => askDelete('story', story), [askDelete])
  const confirmRemoveFriend = () => setDeleteConfig({ visible: true, type: 'unfollow', item: profile })

  const handleConfirmDelete = async () => {
    const { type, item } = deleteConfig
    setDeleteConfig(EMPTY_DELETE)

    try {
      if (type === 'logout') {
        await signOut()
        return
      }

      if (type === 'unfollow') {
        await unfollow()
        return
      }

      if (type === 'post') {
        const { data, error: err } = await supabase.from('posts').delete().eq('id', item.id).eq('author_id', myId).select('id')
        if (err || !data?.length) {
          Alert.alert('Ошибка', err ? humanizeError(err) : 'Не удалось удалить пост.')
          return
        }
        setPosts((prev) => prev.filter((p) => p.id !== item.id))
        setLikedPosts((prev) => prev.filter((p) => p.id !== item.id))
        setTotal((t) => Math.max(0, t - 1))
        setPreviewId(null)
      } else if (type === 'story') {
        await removeStory(item)
        setViewingIndex(null)
      }
    } catch (e) {
      Alert.alert('Ошибка', humanizeError(e))
    }
  }

  const toggleBlock = () => {
    if (isBlocked) { unblock().catch((e) => Alert.alert('Ошибка', humanizeError(e))); return }
    Alert.alert(`Заблокировать @${profile?.username || 'пользователя'}?`, 'Вы не сможете обмениваться сообщениями.', [{ text: 'Отмена', style: 'cancel' }, { text: 'Заблокировать', style: 'destructive', onPress: () => block().catch((e) => Alert.alert('Ошибка', humanizeError(e))) }])
  }

  const openImage = useCallback((uri) => setViewerUri(uri), [])
  const openComments = useCallback((postId) => { setPreviewId(null); navigation.navigate('Comments', { postId }) }, [navigation])
  const openPost = useCallback((item) => setPreviewId(item.id), [])

  const openStory = useCallback((story) => {
    if (!isOwnProfile) markAsViewed(story.id)
    const i = stories.findIndex((x) => x.id === story.id)
    if (i >= 0) setViewingIndex(i)
  }, [stories, isOwnProfile, markAsViewed])

  useEffect(() => {
    if (viewingIndex != null && !stories[viewingIndex]) setViewingIndex(null)
  }, [stories, viewingIndex])

  const openAddStory = () => setEditor({ mode: 'add' })
  const submitStory = async ({ title, videoUri }) => {
    try {
      if (editor?.mode === 'edit') await updateStory(editor.story, { title, videoUri })
      else await addStory({ title, videoUri })
      setEditor(null)
    } catch (e) { Alert.alert('Ошибка', humanizeError(e)) }
  }

  const storyMenu = useCallback((story) => {
    Alert.alert(story.title, undefined, [
      { text: 'Изменить', onPress: () => setEditor({ mode: 'edit', story }) },
      { text: 'Удалить', style: 'destructive', onPress: () => confirmDeleteStory(story) },
      { text: 'Отмена', style: 'cancel' },
    ])
  }, [confirmDeleteStory])

  const previewPost = previewId ? posts.find((p) => p.id === previewId) || likedPosts.find((p) => p.id === previewId) || null : null

  const tabs = useMemo(() => [
    { key: 'posts', label: 'Публикации', icon: 'grid' },
    { key: 'stories', label: 'Истории', icon: 'add-circle-outline' },
    { key: 'moments', label: 'Моменты', icon: 'play-circle-outline' },
    ...(isOwnProfile ? [{ key: 'likes', label: 'Лайки', icon: 'heart-outline' }] : []),
  ], [isOwnProfile])

  const gridData = tab === 'posts' ? posts : tab === 'stories' ? stories : tab === 'likes' ? likedPosts : []

  const renderItem = useCallback(({ item }) => {
    if (tab === 'stories') return <StoryTile item={item} width={tileW} height={tileH} onPress={openStory} />
    return <PostTile item={item} width={tileW} height={tileH} onPress={openPost} />
  }, [tab, tileW, tileH, openStory, openPost])

  if (!profile && loading) return <View style={s.center}><ActivityIndicator size="large" color={NEON} /></View>
  if (!isOwnProfile && (notFound || (!profile && error))) {
    return (
      <View style={[s.center, { paddingTop: insets.top }]}>
        <TouchableOpacity style={[s.roundBtn, s.backBtnAbs, { top: insets.top + 12 }]} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={22} color="#fff" />
        </TouchableOpacity>
        <Ionicons name="person-outline" size={48} color="#27272a" />
        <Text style={s.emptyText}>{notFound ? 'Пользователь не найден' : error}</Text>
        {!notFound && <TouchableOpacity style={s.retryBtn} onPress={() => loadFirst()}><Text style={s.retryText}>Повторить</Text></TouchableOpacity>}
      </View>
    )
  }

  const isVerified = profile?.is_verified ?? true
  const showLinks = !!(profile?.telegram || profile?.vk || profile?.location)
  const hasCover = !!profile?.cover_url

  const header = (
    <View style={s.headerWrap}>
      <View style={s.hero} pointerEvents="none">
        {hasCover && <Image source={{ uri: profile.cover_url }} style={s.heroImg} />}
        <LinearGradient
          colors={
            hasCover
              ? ['rgba(9, 9, 11, 0.95)', 'rgba(9, 9, 11, 0.4)', 'transparent', 'rgba(11, 11, 14, 0.9)', '#030303']
              : ['transparent', 'transparent', 'rgba(172, 230, 79, 0.1)', 'transparent', 'transparent']
          }
          locations={[0, 0.35, 0.55, 0.85, 1]}
          style={StyleSheet.absoluteFill}
        />
        {!hasCover && <MaterialCommunityIcons name="crown-outline" size={150} color={NEON} style={s.heroCrown} />}
      </View>

      <ProfileNavHeader
        insets={insets}
        isOwnProfile={isOwnProfile}
        navigation={navigation}
        isAdmin={currentProfile?.role === 'admin'}
        onOpenSettings={openSettings}
      />

      <View style={[s.headerContent, { paddingTop: insets.top + 70 }]}>

        <View style={s.topRow}>
          <View style={s.avatarBox}>
            <HypeAvatar url={profile?.avatar_url} size={AVATAR} streak={streak} isVerified={isVerified} />
          </View>

          <View style={s.infoCol}>
            <View style={s.nameRow}>
              <Text style={s.name} numberOfLines={1}>{profile?.full_name || 'Без имени'}</Text>
              {isVerified && <View style={{ marginLeft: 6 }}><Seal size={24} /></View>}
            </View>
            <Text style={s.username} numberOfLines={1}>@{profile?.username}</Text>

            <View style={s.badgesRow}>
              <View style={[s.badge, s.badgeLvl]}>
                <MaterialCommunityIcons name="crown" size={13} color={NEON} />
                <Text style={[s.badgeText, { color: '#ecfccb' }]}>HYPE LVL. {levelInfo.level}</Text>
              </View>
              <View style={[s.badge, s.badgeXp]}>
                <Ionicons name="star" size={12} color="#facc15" />
                <Text style={s.badgeText}>{formatXp(levelInfo.xp)} XP</Text>
              </View>
              {streak > 0 && (
                <View style={[s.badge, s.badgeStreak]}>
                  <Ionicons name="flame" size={12} color="#fb923c" />
                  <Text style={s.badgeText}>{streak} {daysWord(streak)}</Text>
                </View>
              )}
            </View>
          </View>
        </View>

        {!isOwnProfile && (
          <View style={s.fullWidthActionsGroup}>
            {isFollowingMe && isFollowing ? (
              <TouchableOpacity style={[s.actionButton, s.friendBadgeFull]} onPress={confirmRemoveFriend} activeOpacity={0.7}>
                <Ionicons name="people" size={18} color={NEON} />
                <Text style={s.friendBadgeText}>Друзья</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[s.actionButton, s.primaryActionButton, isFollowing && s.unfollowBtnFull]}
                onPress={isFollowing ? unfollow : follow}
                disabled={followBusy}
              >
                <Text style={[s.primaryActionText, isFollowing && s.unfollowBtnText]}>
                  {isFollowing ? 'Вы подписаны' : 'Подписаться'}
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[s.actionButton, s.primaryActionButton]}
              onPress={() => navigation.navigate('ChatRoom', { userId: targetId, username: profile?.username })}
            >
              <Text style={s.primaryActionText}>Написать</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={s.fullWidthInfoBlock}>
          <Text style={s.bio}>{profile?.bio || 'Делаю HYPE лучше 💚'}</Text>
          {showLinks && (
            <LinksCard telegram={profile?.telegram} vk={profile?.vk} location={profile?.location} />
          )}
        </View>

        <View style={s.statsRowFullWidth}>
          <Stat value={stats.posts ?? total} label="Публикации" onPress={() => setTab('posts')} />
          <Stat
            value={stats.followers}
            label="Подписчики"
            onPress={() => navigation.push('FollowList', { userId: targetId, type: 'followers', title: 'Подписчики' })}
          />
          <Stat
            value={stats.following}
            label="Подписки"
            onPress={() => navigation.push('FollowList', { userId: targetId, type: 'following', title: 'Подписки' })}
          />
        </View>

        {(isOwnProfile || stories.length > 0) && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.storiesRow} style={{ flexGrow: 0 }}>
            {isOwnProfile && (
              <TouchableOpacity style={s.storyItem} onPress={openAddStory} activeOpacity={0.8}>
                <View style={[s.storyRing, s.addRing]}>
                  <Ionicons name="add" size={32} color={NEON} />
                </View>
                <Text style={s.storyTitle}>Добавить</Text>
              </TouchableOpacity>
            )}
            {stories.map((st) => (
              <StoryCircle
                key={st.id}
                story={st}
                isOwn={isOwnProfile}
                onPress={openStory}
                onLongPress={storyMenu}
                avatarUrl={profile?.avatar_url}
                isViewed={viewedStoryIds.has(st.id)}
              />
            ))}
          </ScrollView>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabsRow} style={{ flexGrow: 0 }}>
          {tabs.map((t) => <TabPill key={t.key} tab={t} active={tab === t.key} onPress={setTab} />)}
        </ScrollView>
      </View>
    </View>
  )

  const renderEmpty = () => {
    if (loading || (tab === 'likes' && likesLoading)) return tab === 'likes' ? <ActivityIndicator style={{ marginTop: 40 }} color={NEON} /> : null
    let icon = 'document-text-outline'
    let text = error || (isOwnProfile ? 'У тебя пока нет публикаций' : 'У пользователя нет публикаций')

    if (tab === 'stories') {
      icon = 'albums-outline'; text = isOwnProfile ? 'Историй пока нет' : 'У пользователя нет историй'
      if (isOwnProfile) return (
        <View style={s.emptyState}>
          <Ionicons name={icon} size={48} color="#27272a" /><Text style={s.emptyText}>{text}</Text>
          <TouchableOpacity style={s.retryBtn} onPress={openAddStory}><Text style={s.retryText}>Добавить историю</Text></TouchableOpacity>
        </View>
      )
    } else if (tab === 'moments') {
      icon = 'play-circle-outline'; text = 'Моменты скоро появятся'
    } else if (tab === 'likes') {
      icon = 'heart-outline'; text = 'Понравившиеся публикации появятся здесь'
    } else if (error) {
      icon = 'cloud-offline-outline'
    }

    return <View style={s.emptyState}><Ionicons name={icon} size={48} color="#27272a" /><Text style={s.emptyText}>{text}</Text></View>
  }

  return (
    <View style={s.container}>
      <FlatList
        data={gridData}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        numColumns={COLS}
        columnWrapperStyle={s.gridRow}
        ListHeaderComponent={header}
        ListEmptyComponent={renderEmpty}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={NEON} />}
        contentContainerStyle={{ paddingBottom: 40 }}
        style={{ flex: 1 }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        initialNumToRender={9}
        maxToRenderPerBatch={9}
        updateCellsBatchingPeriod={50}
        windowSize={7}
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{ marginVertical: 16 }} color={NEON} /> : null}
      />

      {/* ===== ОКНО НАСТРОЕК / РЕДАКТИРОВАНИЯ ПРОФИЛЯ ===== */}
      <Modal
        visible={settingsVisible}
        animationType="slide"
        transparent
        onRequestClose={() => { Keyboard.dismiss(); setSettingsVisible(false) }}
      >
        <KeyboardAvoidingView
          style={s.settingsBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={s.settingsSheet}>
            <View style={s.settingsHeader}>
              <Text style={s.settingsTitle}>Настройки профиля</Text>
              <TouchableOpacity onPress={() => { Keyboard.dismiss(); setSettingsVisible(false) }} hitSlop={10}>
                <Ionicons name="close" size={24} color="#a1a1aa" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={{ flexShrink: 1 }}
              contentContainerStyle={{ paddingBottom: 24 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* Обложка */}
              <TouchableOpacity
                style={s.coverPickWrap}
                onPress={pickCover}
                activeOpacity={0.85}
              >
                {fCover ? (
                  <Image source={{ uri: fCover }} style={s.coverPickImg} />
                ) : (
                  <LinearGradient
                    colors={['#1a1a2e', '#0f0f1a']}
                    style={s.coverPickImg}
                  >
                    <Ionicons name="image-outline" size={30} color="#52525b" />
                    <Text style={s.coverPickText}>Добавить фон</Text>
                  </LinearGradient>
                )}
                <View style={s.coverPickBadge}>
                  <Ionicons name="camera" size={16} color="#fff" />
                </View>
              </TouchableOpacity>

              {/* Аватарка (наезжает на обложку) */}
              <View style={s.avatarPickWrap}>
                <TouchableOpacity onPress={pickAvatar} activeOpacity={0.85} style={s.avatarPickBox}>
                  {fAvatar ? (
                    <Image source={{ uri: fAvatar }} style={s.avatarPickImg} />
                  ) : (
                    <View style={s.avatarPickPlaceholder}>
                      <Text style={s.avatarPickLetter}>
                        {(fUsername?.[0] || 'U').toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={s.avatarPickBadge}>
                    <Ionicons name="camera" size={14} color="#000" />
                  </View>
                </TouchableOpacity>
              </View>

              {/* Секция "Основное" */}
              <Text style={s.sectionLabel}>ОСНОВНОЕ</Text>

              <Text style={s.fieldLabel}>Имя</Text>
              <TextInput
                style={s.fieldInput}
                value={fFullName}
                onChangeText={setFFullName}
                placeholder="Ваше имя"
                placeholderTextColor="#52525b"
                maxLength={50}
              />

              <Text style={s.fieldLabel}>Username</Text>
              <View style={s.usernameRow}>
                <Text style={s.atSign}>@</Text>
                <TextInput
                  style={s.usernameInput}
                  value={fUsername}
                  onChangeText={onUsernameChange}
                  placeholder="username"
                  placeholderTextColor="#52525b"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={20}
                />
              </View>

              <Text style={s.fieldLabel}>О себе</Text>
              <TextInput
                style={[s.fieldInput, { minHeight: 80, textAlignVertical: 'top' }]}
                value={fBio}
                onChangeText={setFBio}
                placeholder="Расскажите о себе"
                placeholderTextColor="#52525b"
                multiline
                maxLength={150}
              />

              {/* Секция "Социальные сети" */}
              <Text style={s.sectionLabel}>СОЦИАЛЬНЫЕ СЕТИ</Text>

              <Text style={s.fieldLabel}>Telegram (ник без @)</Text>
              <TextInput
                style={s.fieldInput}
                value={fTelegram}
                onChangeText={setFTelegram}
                placeholder="username"
                placeholderTextColor="#52525b"
                autoCapitalize="none"
                autoCorrect={false}
              />

              <Text style={s.fieldLabel}>VK</Text>
              <TextInput
                style={s.fieldInput}
                value={fVk}
                onChangeText={setFVk}
                placeholder="vk id"
                placeholderTextColor="#52525b"
                autoCapitalize="none"
                autoCorrect={false}
              />

              <Text style={s.fieldLabel}>Геопозиция</Text>
              <TextInput
                style={s.fieldInput}
                value={fLocation}
                onChangeText={setFLocation}
                placeholder="Россия, Москва"
                placeholderTextColor="#52525b"
              />

              <TouchableOpacity
                style={[s.saveBtn, savingSettings && { opacity: 0.6 }]}
                onPress={saveSettings}
                disabled={savingSettings}
              >
                {savingSettings ? (
                  <ActivityIndicator size="small" color="#000" />
                ) : (
                  <>
                    <Ionicons name="checkmark" size={18} color="#000" />
                    <Text style={s.saveBtnText}>Сохранить</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={s.logoutBtn}
                onPress={() => {
                  Keyboard.dismiss()
                  setSettingsVisible(false)
                  setTimeout(() => setDeleteConfig({ visible: true, type: 'logout', item: null }), 300)
                }}
              >
                <Ionicons name="log-out-outline" size={18} color="#ef4444" />
                <Text style={s.logoutBtnText}>Выйти из аккаунта</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!previewPost} animationType="slide" transparent onRequestClose={() => setPreviewId(null)}>
        <View style={s.sheetBackdrop}>
          <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
            <View style={s.sheetTop}>
              <Text style={s.sheetTitle}>Публикация</Text>
              <TouchableOpacity style={s.roundBtn} onPress={() => setPreviewId(null)}>
                <Ionicons name="close" size={22} color="#fff" />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {previewPost && (
                <PostItem
                  item={previewPost}
                  isOwn={previewPost.author_id ? previewPost.author_id === myId : isOwnProfile}
                  onDelete={deletePost}
                  onLike={toggleLike}
                  onOpenImage={openImage}
                  onOpenComments={openComments}
                />
              )}
            </ScrollView>
            <ImageViewer visible={!!viewerUri} uri={viewerUri || ''} onClose={() => setViewerUri(null)} />
          </View>
        </View>
      </Modal>

      <StoryViewer
        stories={stories}
        index={viewingIndex}
        isOwn={isOwnProfile}
        onIndexChange={setViewingIndex}
        onClose={() => setViewingIndex(null)}
        onDelete={confirmDeleteStory}
      />
      <StoryEditorModal
        visible={!!editor}
        mode={editor?.mode}
        story={editor?.story}
        busy={storyBusy}
        onClose={() => setEditor(null)}
        onSubmit={submitStory}
      />

      <ConfirmModal
        visible={deleteConfig.visible}
        title={
          deleteConfig.type === 'post' ? 'Удалить пост?' :
          deleteConfig.type === 'story' ? 'Удалить историю?' :
          deleteConfig.type === 'logout' ? 'Выйти из аккаунта?' :
          'Удалить из друзей?'
        }
        message={
          deleteConfig.type === 'post' ? 'Пост будет удалён безвозвратно.' :
          deleteConfig.type === 'story' ? `История «${deleteConfig.item?.title}» будет удалена.` :
          deleteConfig.type === 'logout' ? 'Вы уверены, что хотите выйти?' :
          `Вы отпишетесь от @${deleteConfig.item?.username}.`
        }
        confirmText={
          deleteConfig.type === 'logout' ? 'Выйти' :
          deleteConfig.type === 'unfollow' ? 'Отписаться' :
          'Удалить'
        }
        iconName={
          deleteConfig.type === 'logout' ? 'log-out-outline' :
          deleteConfig.type === 'unfollow' ? 'person-remove-outline' :
          'trash-outline'
        }
        isDestructive={
          deleteConfig.type === 'post' || deleteConfig.type === 'story'
        }
        onCancel={() => setDeleteConfig(EMPTY_DELETE)}
        onConfirm={handleConfirmDelete}
      />
    </View>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  center: { flex: 1, backgroundColor: '#09090b', justifyContent: 'center', alignItems: 'center', padding: 24 },
  headerWrap: { backgroundColor: '#09090b' },

  navHeader: {
    position: 'absolute', top: 0, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingBottom: 10, zIndex: 10,
  },
  logoWrap: { flexDirection: 'row', alignItems: 'center' },
  logoImage: { width: 110, height: 36, marginLeft: -15 },

  navActions: { flexDirection: 'row', gap: 12 },
  navBtn: {
    width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },

  hero: { position: 'absolute', top: 0, left: 0, right: 0, height: 380, overflow: 'hidden' },
  heroImg: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%', resizeMode: 'cover', opacity: 1 },
  heroCrown: {
    position: 'absolute', top: 20, right: 6, opacity: 0.8, transform: [{ rotate: '8deg' }],
    textShadowColor: NEON, textShadowRadius: 22, textShadowOffset: { width: 0, height: 0 },
  },

  roundBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#18181b', borderWidth: 1, borderColor: '#27272a', justifyContent: 'center', alignItems: 'center' },
  backBtnAbs: { position: 'absolute', left: 20 },

  headerContent: { paddingHorizontal: 16, paddingBottom: 4 },

  topRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 16 },
  avatarBox: { marginRight: 14, marginTop: 6 },
  infoCol: { flex: 1, paddingTop: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  name: { fontSize: 24, fontWeight: '800', color: '#fff', flexShrink: 1 },
  username: { fontSize: 14, color: '#c5d1bb', marginBottom: 8, fontWeight: '700' },

  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(17,17,19,0.85)', paddingHorizontal: 7, paddingVertical: 5,
    borderRadius: 10, borderWidth: 1, borderColor: '#27272a',
  },
  badgeLvl: { borderColor: 'rgba(163,230,53,0.7)' },
  badgeXp: { borderColor: 'rgba(250,204,21,0.35)' },
  badgeStreak: { borderColor: 'rgba(251,146,60,0.55)' },
  badgeText: { color: '#e4e4e7', fontSize: 10.5, fontWeight: '800' },

  fullWidthActionsGroup: { flexDirection: 'row', gap: 10, width: '100%', marginBottom: 16 },
  actionButton: { flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  primaryActionButton: { backgroundColor: NEON },
  primaryActionText: { color: '#000', fontWeight: '800', fontSize: 15 },
  friendBadgeFull: { backgroundColor: 'rgba(163,230,53,0.1)', borderWidth: 1, borderColor: NEON },
  friendBadgeText: { color: NEON, fontWeight: '800', fontSize: 15 },
  unfollowBtnFull: { backgroundColor: '#111113', borderWidth: 1, borderColor: '#3f3f46' },
  unfollowBtnText: { color: '#e4e4e7' },

  fullWidthInfoBlock: { marginBottom: 16 },
  bio: { fontSize: 14, color: '#e4e4e7', lineHeight: 20, marginBottom: 12, paddingHorizontal: 4 },

  linksCard: {
    backgroundColor: 'rgba(17,17,19,0.92)', borderRadius: 18, borderWidth: 1, borderColor: '#26262a',
    paddingVertical: 13, paddingHorizontal: 14, gap: 10,
  },
  linkRow: { flexDirection: 'row', alignItems: 'center' },
  linkIcon: { width: 22, alignItems: 'center', marginRight: 10 },
  linkLabel: { flex: 1, color: '#e4e4e7', fontSize: 13.5, fontWeight: '600' },
  linkValue: { color: NEON, fontWeight: '600' },
  linkMuted: { color: '#a1a1aa', fontWeight: '500' },

  statsRowFullWidth: {
    flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center',
    backgroundColor: 'rgba(17,17,19,0.5)', borderRadius: 16, paddingVertical: 14,
    marginBottom: 16, borderWidth: 1, borderColor: '#1f1f23',
  },
  stat: { alignItems: 'center' },
  statValue: { color: '#fff', fontSize: 20, fontWeight: '800' },
  statLabel: { color: '#a1a1aa', fontSize: 12, marginTop: 2 },

  storiesRow: { gap: 12, paddingTop: 2, paddingBottom: 4, paddingRight: 8 },
  storyItem: { width: 72, alignItems: 'center' },
  storyRing: {
    width: 68, height: 68, borderRadius: 34, borderWidth: 2.5, borderColor: NEON, padding: 3,
    backgroundColor: '#09090b', shadowColor: NEON, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 8, elevation: 6,
  },
  storyRingViewed: { borderColor: '#3f3f46', shadowOpacity: 0, elevation: 0 },
  addRing: { borderColor: '#3f3f46', borderWidth: 1.5, backgroundColor: '#111113', padding: 0, justifyContent: 'center', alignItems: 'center', shadowOpacity: 0, elevation: 0 },
  storyImg: { width: '100%', height: '100%', borderRadius: 30 },
  storyImgEmpty: { backgroundColor: '#18181b', justifyContent: 'center', alignItems: 'center' },
  storyTitle: { color: '#e4e4e7', fontSize: 12, marginTop: 8, maxWidth: 72, textAlign: 'center' },

  tabsRow: { gap: 8, paddingTop: 18, paddingBottom: 14, paddingRight: 4 },
  tabPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 22, backgroundColor: '#0f0f11', borderWidth: 1, borderColor: '#2a2a2e',
  },
  tabPillActive: {
    backgroundColor: 'rgba(163,230,53,0.12)', borderColor: NEON,
    shadowColor: NEON, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.35, shadowRadius: 8, elevation: 3,
  },
  tabText: { color: '#d4d4d8', fontSize: 13.5, fontWeight: '600' },
  tabTextActive: { color: '#fff' },

  gridRow: { gap: GAP, paddingHorizontal: PAD, marginBottom: GAP },
  tile: { borderRadius: 16, overflow: 'hidden', backgroundColor: '#111113', borderWidth: 1, borderColor: '#1f1f23' },
  textTile: { flex: 1, padding: 10, justifyContent: 'center', alignItems: 'center', backgroundColor: '#111113' },
  textTileText: { color: '#e4e4e7', fontSize: 12, lineHeight: 17 },
  tileShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 38, backgroundColor: 'rgba(0,0,0,0.45)' },
  tileBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 10, paddingBottom: 9,
  },
  tileStat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tileStatText: { color: '#fff', fontSize: 12, fontWeight: '600', flexShrink: 1 },
  tileChip: {
    position: 'absolute', top: 8, left: 8, maxWidth: '75%', flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 4,
  },
  tileChipText: { color: '#fff', fontSize: 11, fontWeight: '600', flexShrink: 1 },
  tilePin: {
    position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center',
  },
  tileCenter: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center' },
  tilePlay: { width: 34, height: 34, borderRadius: 17, backgroundColor: NEON, justifyContent: 'center', alignItems: 'center', paddingLeft: 2 },

  // ===== НАСТРОЙКИ ПРОФИЛЯ =====
  settingsBackdrop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end',
  },
  settingsSheet: {
    backgroundColor: '#111113',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.25)',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 16,
    maxHeight: '92%',
  },
  settingsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  settingsTitle: { color: '#fff', fontSize: 19, fontWeight: '800' },

  // Обложка и аватар в настройках
  coverPickWrap: {
    width: '100%',
    height: 120,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    position: 'relative',
  },
  coverPickImg: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverPickText: {
    color: '#52525b',
    fontSize: 13,
    marginTop: 6,
    fontWeight: '600',
  },
  coverPickBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },

  avatarPickWrap: {
    alignItems: 'center',
    marginTop: -36,
    marginBottom: 4,
  },
  avatarPickBox: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 3,
    borderColor: '#111113',
    position: 'relative',
    overflow: 'visible',
  },
  avatarPickImg: {
    width: '100%',
    height: '100%',
    borderRadius: 42,
  },
  avatarPickPlaceholder: {
    width: '100%',
    height: '100%',
    borderRadius: 42,
    backgroundColor: '#27272a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarPickLetter: {
    color: '#fff',
    fontSize: 32,
    fontWeight: '800',
  },
  avatarPickBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: NEON,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#111113',
  },

  sectionLabel: {
    color: NEON,
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 14,
    marginBottom: 4,
    marginLeft: 2,
  },

  fieldLabel: {
    color: '#a1a1aa',
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 8,
    marginLeft: 2,
  },
  fieldInput: {
    backgroundColor: '#18181b',
    color: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272a',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },

  // Username с @
  usernameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#18181b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272a',
    paddingHorizontal: 14,
  },
  atSign: {
    color: NEON,
    fontSize: 16,
    fontWeight: '800',
    marginRight: 2,
  },
  usernameInput: {
    flex: 1,
    color: '#fff',
    fontSize: 15,
    paddingVertical: 12,
  },

  saveBtn: {
    marginTop: 18,
    height: 48,
    borderRadius: 14,
    backgroundColor: NEON,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  saveBtnText: { color: '#000', fontWeight: '800', fontSize: 15 },
  logoutBtn: {
    marginTop: 12,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(239,68,68,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.4)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutBtnText: { color: '#ef4444', fontWeight: '800', fontSize: 15 },

  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '88%', backgroundColor: '#09090b', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderWidth: 1, borderColor: 'rgba(163,230,53,0.3)', paddingTop: 14,
  },
  sheetTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12 },
  sheetTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },

  postCard: { backgroundColor: '#18181b', marginHorizontal: 16, marginBottom: 16, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#27272a' },
  postTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  postDate: { color: '#71717a', fontSize: 12 },
  postText: { color: '#fff', fontSize: 15, lineHeight: 22, marginBottom: 12 },
  postImage: { width: '100%', height: 260, borderRadius: 12, resizeMode: 'cover' },
  postFooter: { flexDirection: 'row', gap: 24, marginTop: 12 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionText: { color: '#a1a1aa', fontSize: 14 },

  emptyState: { alignItems: 'center', marginTop: 30, paddingHorizontal: 24 },
  emptyText: { color: '#666', marginTop: 10, textAlign: 'center' },
  retryBtn: { marginTop: 16, backgroundColor: NEON, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20 },
  retryText: { color: '#000', fontWeight: 'bold' },
})