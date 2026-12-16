import { useEffect, useState, useCallback, useRef, memo } from 'react'
import {
  View, FlatList, Text, Image, StyleSheet, RefreshControl, Pressable,
  Alert, TouchableOpacity, ActivityIndicator, ScrollView,
} from 'react-native'
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { uniqueChannel, humanizeError } from '../lib/utils'
import ImageViewer from '../components/ImageViewer'
import StoryViewer from '../components/StoryViewer'
import StoryEditorModal from '../components/StoryEditorModal'
import ConfirmModal from '../components/ConfirmModal'
import { useStories } from '../hooks/useStories'
import { useFocusEffect } from '@react-navigation/native'

const PAGE_SIZE = 20
const NEON = '#a3e635'

const timeAgo = (dateString) => {
  if (!dateString) return ''
  const date = new Date(dateString)
  const now = new Date()
  const diffInSeconds = Math.floor((now - date) / 1000)

  if (diffInSeconds < 60) return 'только что'
  const diffInMinutes = Math.floor(diffInSeconds / 60)
  if (diffInMinutes < 60) return `${diffInMinutes} мин назад`
  const diffInHours = Math.floor(diffInMinutes / 60)
  if (diffInHours < 24) return `${diffInHours} ч назад`
  const diffInDays = Math.floor(diffInHours / 24)
  if (diffInDays < 7) return `${diffInDays} дн назад`
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

const PostCard = memo(function PostCard({
  item, isOwn, onLike, onDelete, onOpenProfile, onOpenImage, onOpenComments, onOpenMenu,
}) {
  const canOpen = !!item.author_id
  const isPopular = item.likes_count > 100 || item.comments_count > 20 || true

  return (
    <View style={s.postCard}>
      <View style={s.postHeader}>
        <Pressable style={s.postAuthor} disabled={!canOpen} onPress={() => onOpenProfile(item.author_id)}>
          <View style={s.avatarRing}>
            {item.avatar_url ? (
              <Image source={{ uri: item.avatar_url }} style={s.postAvatar} />
            ) : (
              <View style={[s.postAvatar, s.postAvatarPlaceholder]}>
                <Text style={s.avatarLetter}>{item.username?.[0]?.toUpperCase() || '?'}</Text>
              </View>
            )}
          </View>

          <View style={s.postAuthorInfo}>
            <View style={s.nameRow}>
              <Text style={s.postUsername}>{item.username || 'Пользователь'}</Text>
              <MaterialCommunityIcons name="check-decagram" size={14} color={NEON} style={{ marginLeft: 4 }} />
            </View>
            <View style={s.metaRow}>
              <Text style={s.postHandle}>@{item.username || 'user'}</Text>
              <Text style={s.dot}>·</Text>
              <Text style={s.postTime}>{timeAgo(item.created_at)}</Text>
            </View>
          </View>
        </Pressable>

        <TouchableOpacity onPress={() => onOpenMenu(item)} hitSlop={10} style={s.menuBtn}>
          <Ionicons name="ellipsis-vertical" size={20} color="#a1a1aa" />
        </TouchableOpacity>
      </View>

      {isPopular && (
        <View style={s.popularBadge}>
          <Text style={s.popularText}>ПОПУЛЯРНОЕ</Text>
        </View>
      )}

      {!!item.content && <Text style={s.postText}>{item.content}</Text>}

      {!!item.image_url && (
        <Pressable onPress={() => onOpenImage(item.image_url)}>
          <Image source={{ uri: item.image_url }} style={s.postImage} />
        </Pressable>
      )}

      <View style={s.postFooter}>
        <View style={s.actionGroup}>
          <TouchableOpacity style={s.actionBtn} onPress={() => onLike(item)}>
            <Ionicons name={item.is_liked ? 'heart' : 'heart-outline'} size={22} color={item.is_liked ? '#ef4444' : NEON} />
            <Text style={[s.actionText, item.is_liked && { color: '#ef4444' }]}>{item.likes_count || 0}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={s.actionBtn} onPress={() => onOpenComments(item.id)}>
            <Ionicons name="chatbubble-outline" size={20} color="#a1a1aa" />
            <Text style={s.actionText}>{item.comments_count || 0}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={s.actionBtn}>
            <Ionicons name="arrow-redo-outline" size={20} color="#a1a1aa" />
            <Text style={s.actionText}>Поделиться</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={s.actionBtn} hitSlop={10}>
          <Ionicons name="bookmark-outline" size={22} color="#a1a1aa" />
        </TouchableOpacity>
      </View>
    </View>
  )
})

const Composer = memo(function Composer({ profile, onPress }) {
  return (
    <View style={s.headerContainer}>
      <Pressable style={s.composerBar} onPress={onPress}>
        <View style={s.avatarGlow}>
          {profile?.avatar_url ? (
            <Image source={{ uri: profile.avatar_url }} style={s.miniAvatar} />
          ) : (
            <Text style={s.avatarLetter}>{profile?.username?.[0]?.toUpperCase() || 'U'}</Text>
          )}
        </View>
        <View style={s.inputFake}>
          <Text style={s.placeholderText}>Что у тебя происходит?</Text>
          <View style={s.composerActions}>
            <Ionicons name="image-outline" size={22} color="#a1a1aa" style={{ marginRight: 12 }} />
            <View style={s.plusButton}><Ionicons name="add" size={20} color="#000" /></View>
          </View>
        </View>
      </Pressable>
    </View>
  )
})

const FeedStoryCircle = memo(function FeedStoryCircle({ group, onPress, isMe, hasUnviewed }) {
  return (
    <TouchableOpacity style={s.storyItem} activeOpacity={0.8} onPress={() => onPress(group)}>
      <View style={[s.storyRing, !hasUnviewed && s.storyRingViewed]}>
        {group.avatar_url ? (
          <Image source={{ uri: group.avatar_url }} style={s.storyImg} />
        ) : (
          <View style={[s.storyImg, s.storyImgEmpty]}>
            <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 20 }}>
              {group.username?.[0]?.toUpperCase()}
            </Text>
          </View>
        )}
      </View>
      <Text style={s.storyTitle} numberOfLines={1}>
        {isMe ? 'Моя история' : group.username}
      </Text>
    </TouchableOpacity>
  )
})

export default function FeedScreen({ navigation }) {
  const { user, profile } = useAuth()
  const myId = user?.id

  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [hasNew, setHasNew] = useState(false)
  const [error, setError] = useState(null)
  const [viewerUri, setViewerUri] = useState(null)

  const [feedStoryGroups, setFeedStoryGroups] = useState([])
  const [viewingGroupIndex, setViewingGroupIndex] = useState(null)
  const [viewingStoryIndex, setViewingStoryIndex] = useState(0)
  const [editorVisible, setEditorVisible] = useState(false)

  const [postToDelete, setPostToDelete] = useState(null)
  const [reportedIds, setReportedIds] = useState(() => new Set())

  const { stories: myStories, viewedStoryIds, markAsViewed, busy: storyBusy, addStory, reload: reloadMyStories } = useStories(myId)

  const listRef = useRef(null)
  const reqId = useRef(0)
  const postsLen = useRef(0)
  const loadingMoreRef = useRef(false)
  const pendingLikes = useRef(new Set())

  useEffect(() => { postsLen.current = posts.length }, [posts.length])

  const loadFeedStories = useCallback(async () => {
    if (!myId) return
    try {
      const { data: follows } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', myId)

      const friendIds = (follows || []).map(f => f.following_id)

      let friendStories = []
      let friendProfiles = []

      if (friendIds.length > 0) {
        const { data: profs } = await supabase.from('profiles').select('id, username, avatar_url').in('id', friendIds)
        if (profs) friendProfiles = profs
        const { data: stories } = await supabase.from('stories').select('*').in('user_id', friendIds).order('created_at', { ascending: true })
        if (stories) friendStories = stories
      }

      const myStoriesWithAuthor = (myStories || []).map(st => ({ ...st, author: { id: myId, username: profile?.username, avatar_url: profile?.avatar_url } }))
      const friendStoriesWithAuthor = friendStories.map(st => {
        const author = friendProfiles.find(p => p.id === st.user_id) || { id: st.user_id, username: 'User', avatar_url: null }
        return { ...st, author }
      })

      const allStories = [...myStoriesWithAuthor, ...friendStoriesWithAuthor]

      const groups = {}
      allStories.forEach(story => {
        const uid = story.user_id
        if (!groups[uid]) {
          groups[uid] = { user_id: uid, username: story.author?.username || 'User', avatar_url: story.author?.avatar_url, stories: [], latestTime: new Date(story.created_at).getTime() }
        }
        groups[uid].stories.push(story)
        if (new Date(story.created_at).getTime() > groups[uid].latestTime) groups[uid].latestTime = new Date(story.created_at).getTime()
      })

      const sortedGroups = Object.values(groups).sort((a, b) => {
        const aHasUnviewed = a.stories.some(st => !viewedStoryIds.has(st.id))
        const bHasUnviewed = b.stories.some(st => !viewedStoryIds.has(st.id))

        if (aHasUnviewed === bHasUnviewed) {
          return b.latestTime - a.latestTime
        }
        return aHasUnviewed ? -1 : 1
      })

      setFeedStoryGroups(sortedGroups)
    } catch (e) { console.error(e) }
  }, [myId, myStories, profile, viewedStoryIds])

  useEffect(() => { loadFeedStories() }, [loadFeedStories])

  const openStoryGroup = (group) => {
    const idx = feedStoryGroups.findIndex(g => g.user_id === group.user_id)
    if (idx >= 0) {
      setViewingGroupIndex(idx)
      setViewingStoryIndex(0)
      markAsViewed(group.stories[0].id)
    }
  }

  const handleStoryIndexChange = (newIndex) => {
    setViewingStoryIndex(newIndex)
    const story = feedStoryGroups[viewingGroupIndex]?.stories[newIndex]
    if (story) markAsViewed(story.id)
  }

  const activeGroup = viewingGroupIndex !== null ? feedStoryGroups[viewingGroupIndex] : null

  const loadFeed = useCallback(async (isRefresh = false) => {
    const id = ++reqId.current
    if (isRefresh) setRefreshing(true)
    try {
      const { data, error: err } = await supabase.rpc('get_feed', { p_limit: PAGE_SIZE, p_offset: 0 })
      if (id !== reqId.current) return
      if (err) setError(humanizeError(err))
      else {
        const list = data || []
        setPosts(list)
        setHasMore(list.length === PAGE_SIZE)
        setHasNew(false)
        setError(null)
      }
    } catch (e) { if (id === reqId.current) setError(humanizeError(e)) }
    finally { if (id === reqId.current) { setLoading(false); setRefreshing(false) } }
  }, [])

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || !hasMore || loading || refreshing) return
    loadingMoreRef.current = true; setLoadingMore(true)
    const id = reqId.current
    try {
      const { data, error: err } = await supabase.rpc('get_feed', { p_limit: PAGE_SIZE, p_offset: postsLen.current })
      if (id !== reqId.current || err) return
      const list = data || []
      setPosts((prev) => { const seen = new Set(prev.map((p) => p.id)); return [...prev, ...list.filter((p) => !seen.has(p.id))] })
      setHasMore(list.length === PAGE_SIZE)
    } finally { loadingMoreRef.current = false; setLoadingMore(false) }
  }, [hasMore, loading, refreshing])

  useFocusEffect(
    useCallback(() => {
      loadFeed(false)
    }, [loadFeed])
  )

  useEffect(() => {
    const channel = supabase
      .channel(uniqueChannel('feed'))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts' }, (payload) => {
        if (payload.new?.author_id === myId) {
          setTimeout(() => {
            loadFeed(false)
            listRef.current?.scrollToOffset({ offset: 0, animated: true })
          }, 300)
        } else {
          setHasNew(true)
        }
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'posts' }, (payload) => {
        const id = payload.old?.id
        if (!id) return
        setPosts((prev) => prev.filter((p) => p.id !== id))
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'posts' }, (payload) => {
        const row = payload.new
        if (!row?.id) return
        setPosts((prev) => prev.map((p) => (p.id === row.id ? {
          ...p,
          content: row.content ?? p.content,
          image_url: row.image_url ?? p.image_url,
          likes_count: row.likes_count ?? p.likes_count,
          comments_count: row.comments_count ?? p.comments_count,
        } : p)))
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [loadFeed, myId])

  useEffect(() => {
    if (!myId) return
    const ch = supabase
      .channel(uniqueChannel(`stories:${myId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stories' }, () => { loadFeedStories() })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [myId, loadFeedStories])

  const toggleLike = useCallback(async (post) => {
    if (!myId || pendingLikes.current.has(post.id)) return
    pendingLikes.current.add(post.id)
    const wasLiked = !!post.is_liked
    const setLiked = (liked) => setPosts((prev) => prev.map((p) => p.id === post.id ? { ...p, is_liked: liked, likes_count: Math.max(0, (p.likes_count || 0) + (liked ? 1 : -1)) } : p))
    setLiked(!wasLiked)
    let failure = null
    try {
      const { error: err } = wasLiked ? await supabase.from('likes').delete().eq('post_id', post.id).eq('user_id', myId) : await supabase.from('likes').insert({ post_id: post.id, user_id: myId })
      if (err && err.code !== '23505') failure = err
    } catch (e) { failure = e } finally { pendingLikes.current.delete(post.id) }
    if (failure) setLiked(wasLiked)
  }, [myId])

  const deletePost = useCallback((post) => {
    setPostToDelete(post)
  }, [])

  const handleConfirmDeletePost = async () => {
    if (!postToDelete) return
    const postId = postToDelete.id
    setPostToDelete(null)

    const { data, error: err } = await supabase
      .from('posts')
      .delete()
      .eq('id', postId)
      .eq('author_id', myId)
      .select('id')

    if (err || !data?.length) {
      Alert.alert('Ошибка', err ? humanizeError(err) : 'Не удалось удалить пост.')
      return
    }
    setPosts((prev) => prev.filter((p) => p.id !== postId))
  }

  const reportPost = useCallback(async (post, reason) => {
    if (!myId) return
    if (reportedIds.has(post.id)) {
      return Alert.alert('Жалоба уже отправлена', 'Вы уже пожаловались на этот пост.')
    }
    const { error } = await supabase.rpc('report_content', {
      p_type: 'post',
      p_id: post.id,
      p_reason: reason,
    })
    if (error) {
      if (error.code === '23505') {
        setReportedIds(prev => new Set(prev).add(post.id))
        return Alert.alert('Жалоба уже отправлена', 'Вы уже пожаловались на этот пост.')
      }
      return Alert.alert('Ошибка', humanizeError(error))
    }
    setReportedIds(prev => new Set(prev).add(post.id))
    Alert.alert('Спасибо', 'Жалоба отправлена модератору.')
  }, [myId, reportedIds])

  const askReportReason = (post) => {
    Alert.alert('Причина жалобы', 'Выберите причину', [
      { text: 'Спам', onPress: () => reportPost(post, 'Спам') },
      { text: 'Оскорбление', onPress: () => reportPost(post, 'Оскорбление') },
      { text: 'Мошенничество', onPress: () => reportPost(post, 'Мошенничество') },
      { text: 'Отмена', style: 'cancel' },
    ])
  }

  const openPostMenu = useCallback((post) => {
    const isOwn = !!post.author_id && post.author_id === myId
    const alreadyReported = reportedIds.has(post.id)

    const options = []
    if (!isOwn) {
      options.push({
        text: alreadyReported ? 'Жалоба отправлена' : 'Пожаловаться',
        style: alreadyReported ? 'default' : 'destructive',
        onPress: alreadyReported
          ? undefined
          : () => askReportReason(post),
      })
    } else {
      options.push({
        text: 'Удалить',
        style: 'destructive',
        onPress: () => deletePost(post),
      })
    }
    options.push({ text: 'Отмена', style: 'cancel' })
    Alert.alert('Публикация', undefined, options)
  }, [myId, reportedIds, deletePost])

  const openProfile = useCallback((authorId) => {
    if (!authorId) return
    if (authorId === myId) navigation.navigate('Profile', { screen: 'MyProfile' })
    else navigation.navigate('Profile', { screen: 'UserProfile', params: { userId: authorId } })
  }, [navigation, myId])

  const openComposer = useCallback(() => navigation.navigate('CreatePost'), [navigation])
  const openImage = useCallback((uri) => setViewerUri(uri), [])
  const openComments = useCallback((postId) => navigation.navigate('Comments', { postId }), [navigation])

  const renderItem = useCallback(({ item }) => (
    <PostCard
      item={item}
      isOwn={!!item.author_id && item.author_id === myId}
      onLike={toggleLike}
      onDelete={deletePost}
      onOpenProfile={openProfile}
      onOpenImage={openImage}
      onOpenComments={openComments}
      onOpenMenu={openPostMenu}
    />
  ), [myId, toggleLike, deletePost, openProfile, openImage, openComments, openPostMenu])

  const showNew = () => { listRef.current?.scrollToOffset({ offset: 0, animated: true }); loadFeed() }

  const submitStory = async ({ title, videoUri }) => {
    try { await addStory({ title, videoUri }); setEditorVisible(false) } catch (e) { Alert.alert('Ошибка', humanizeError(e)) }
  }

  // 👇 ШАПКА: баннер поддержки + истории + поле создания поста 👇
  const HeaderComponent = (
    <View>
      {/* Баннер "Поддержать проект" */}
      <View style={s.donateWrap}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => navigation.navigate('Donate')}
        >
          <LinearGradient
            colors={['rgba(163,230,53,0.22)', 'rgba(163,230,53,0.05)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={s.donateCard}
          >
            <View style={s.donateIconWrap}>
              <Ionicons name="heart" size={20} color={NEON} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.donateTitle}>Поддержать проект</Text>
              <Text style={s.donateSubtitle}>Помоги развитию HYPE 💚</Text>
            </View>
            <View style={s.donateArrow}>
              <Ionicons name="arrow-forward" size={18} color="#000" />
            </View>
          </LinearGradient>
        </TouchableOpacity>
      </View>

      <View style={s.storiesWrapper}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.storiesScroll}>
          <TouchableOpacity style={s.storyItem} onPress={() => setEditorVisible(true)} activeOpacity={0.8}>
            <View style={[s.storyRing, s.addRing]}>
              <Ionicons name="add" size={32} color={NEON} />
            </View>
            <Text style={s.storyTitle}>Добавить</Text>
          </TouchableOpacity>

          {feedStoryGroups.map(group => {
            const hasUnviewed = group.stories.some(st => !viewedStoryIds.has(st.id))
            return (
              <FeedStoryCircle
                key={group.user_id}
                group={group}
                isMe={group.user_id === myId}
                hasUnviewed={hasUnviewed}
                onPress={openStoryGroup}
              />
            )
          })}
        </ScrollView>
      </View>

      <Composer profile={profile} onPress={openComposer} />
    </View>
  )

  return (
    <View style={s.screen}>
      <FlatList
        ref={listRef}
        data={posts}
        keyExtractor={(p) => String(p.id)}
        renderItem={renderItem}
        ListHeaderComponent={HeaderComponent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { loadFeed(true); reloadMyStories(); }} tintColor={NEON} />}
        contentContainerStyle={{ paddingBottom: 20 }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
        removeClippedSubviews
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{ marginVertical: 16 }} color={NEON} /> : null}
        ListEmptyComponent={
          loading ? <ActivityIndicator style={{ marginTop: 40 }} size="large" color={NEON} /> : (
            <View style={s.emptyState}>
              <Ionicons name={error ? 'cloud-offline-outline' : 'newspaper-outline'} size={48} color="#27272a" />
              <Text style={s.emptyText}>{error || 'Пока нет постов. Напиши первый!'}</Text>
            </View>
          )
        }
      />

      {hasNew && (
        <TouchableOpacity style={s.newPill} onPress={showNew} activeOpacity={0.85}>
          <Ionicons name="arrow-up" size={16} color="#000" />
          <Text style={s.newPillText}>Новые посты</Text>
        </TouchableOpacity>
      )}

      <ImageViewer visible={!!viewerUri} uri={viewerUri || ''} onClose={() => setViewerUri(null)} />

      {activeGroup && (
        <StoryViewer
          stories={activeGroup.stories}
          index={viewingStoryIndex}
          isOwn={activeGroup.user_id === myId}
          onIndexChange={handleStoryIndexChange}
          onClose={() => { setViewingGroupIndex(null); loadFeedStories(); }}
          onDelete={() => {}}
        />
      )}

      <StoryEditorModal visible={editorVisible} mode="add" busy={storyBusy} onClose={() => setEditorVisible(false)} onSubmit={submitStory} />

      <ConfirmModal
        visible={!!postToDelete}
        title="Удалить пост?"
        message="Это действие нельзя отменить."
        onCancel={() => setPostToDelete(null)}
        onConfirm={handleConfirmDeletePost}
      />
    </View>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#09090b' },

  // Баннер поддержки
  donateWrap: { paddingHorizontal: 12, paddingTop: 12 },
  donateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.35)',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  donateIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(163,230,53,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  donateTitle: { color: '#fff', fontSize: 15, fontWeight: '800' },
  donateSubtitle: { color: '#a1a1aa', fontSize: 12.5, marginTop: 2 },
  donateArrow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: NEON,
    justifyContent: 'center',
    alignItems: 'center',
  },

  storiesWrapper: { paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: '#18181b' },
  storiesScroll: { paddingHorizontal: 16, gap: 14 },
  storyItem: { width: 72, alignItems: 'center' },
  storyRing: {
    width: 68, height: 68, borderRadius: 34, borderWidth: 2.5, borderColor: NEON, padding: 3,
    backgroundColor: '#09090b', shadowColor: NEON, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 8, elevation: 6,
  },
  storyRingViewed: { borderColor: '#3f3f46', shadowOpacity: 0, elevation: 0 },
  addRing: { borderColor: '#3f3f46', borderWidth: 1.5, backgroundColor: '#111113', padding: 0, justifyContent: 'center', alignItems: 'center', shadowOpacity: 0, elevation: 0 },
  storyImg: { width: '100%', height: '100%', borderRadius: 30 },
  storyImgEmpty: { backgroundColor: '#27272a', justifyContent: 'center', alignItems: 'center' },
  storyTitle: { color: '#e4e4e7', fontSize: 12, marginTop: 8, maxWidth: 72, textAlign: 'center' },

  headerContainer: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#18181b' },
  composerBar: { flexDirection: 'row', alignItems: 'center' },
  avatarGlow: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: NEON, shadowColor: NEON, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 8, elevation: 5, marginRight: 12 },
  miniAvatar: { width: 40, height: 40, borderRadius: 20 },
  avatarLetter: { color: '#fff', fontWeight: 'bold', fontSize: 18 },
  inputFake: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#18181b', borderRadius: 24, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1, borderColor: '#27272a' },
  placeholderText: { color: '#a1a1aa', fontSize: 15 },
  composerActions: { flexDirection: 'row', alignItems: 'center' },
  plusButton: { width: 28, height: 28, borderRadius: 14, backgroundColor: NEON, justifyContent: 'center', alignItems: 'center' },

  postCard: { backgroundColor: '#111113', marginHorizontal: 12, marginTop: 12, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#27272a' },
  postHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  postAuthor: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
  avatarRing: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: '#3f3f46', justifyContent: 'center', alignItems: 'center', padding: 2 },
  postAvatar: { width: 36, height: 36, borderRadius: 18 },
  postAvatarPlaceholder: { backgroundColor: '#27272a', justifyContent: 'center', alignItems: 'center' },
  postAuthorInfo: { flexShrink: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  postUsername: { fontWeight: 'bold', color: '#fff', fontSize: 15 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  postHandle: { color: '#a1a1aa', fontSize: 13 },
  dot: { color: '#a1a1aa', fontSize: 13 },
  postTime: { color: '#a1a1aa', fontSize: 13 },
  menuBtn: { padding: 4 },

  popularBadge: { alignSelf: 'flex-start', backgroundColor: 'rgba(163, 230, 53, 0.1)', borderWidth: 1, borderColor: NEON, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 12 },
  popularText: { color: NEON, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },

  postText: { color: '#e4e4e7', fontSize: 15, lineHeight: 22, marginBottom: 12 },
  postImage: { width: '100%', height: 220, resizeMode: 'cover', borderRadius: 12 },

  postFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  actionGroup: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionText: { color: '#a1a1aa', fontSize: 14, fontWeight: '500' },

  emptyState: { alignItems: 'center', marginTop: 60, paddingHorizontal: 24 },
  emptyText: { color: '#666', marginTop: 10, textAlign: 'center' },
  newPill: { position: 'absolute', top: 12, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: NEON, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, shadowColor: NEON, shadowOpacity: 0.5, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
  newPillText: { color: '#000', fontWeight: 'bold', fontSize: 13 },
})