import { useState, useEffect, useRef, useCallback, memo } from 'react'
import {
  View, Text, TextInput, TouchableOpacity, Pressable, FlatList, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, AppState, Keyboard, Modal, Image,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as ImagePicker from 'expo-image-picker'
import { VideoView, useVideoPlayer } from 'expo-video'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useBlock } from '../hooks/useBlock'
import { uploadImage } from '../lib/uploadImage'
import { uploadVideo } from '../lib/uploadVideo'
import { Alert, DialogHost } from '../components/Dialog'
import ImageViewer from '../components/ImageViewer'
import {
  isUuid, makeClientId, uniqueChannel, formatTime, formatDayLabel, isSameDay, humanizeError,
} from '../lib/utils'

const PAGE_SIZE = 30
const MAX_LEN = 2000
const TYPING_THROTTLE = 2000
const TYPING_TIMEOUT = 3500
const MEDIA_BUCKET = 'chat-media'
const NBSP = '\u00A0' // Невидимый символ-заглушка для пустого текста
const COLS = 'id, sender_id, receiver_id, content, image_url, video_url, created_at, is_read, delivered_at, deleted_at, client_id'

const ts = (m) => new Date(m.created_at).getTime()
const byNewest = (a, b) => ts(b) - ts(a) || String(b.id).localeCompare(String(a.id))

function mergeMessages(prev, incoming) {
  const clientIds = new Set(incoming.map((m) => m.client_id).filter(Boolean))
  const byId = new Map()
  for (const m of prev) {
    if (m.local && m.client_id && clientIds.has(m.client_id)) continue
    byId.set(m.id, m)
  }
  for (const m of incoming) byId.set(m.id, m)
  return Array.from(byId.values()).sort(byNewest)
}

const patchMessage = (prev, updated) =>
  prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))

function VideoModal({ uri, onClose }) {
  const player = useVideoPlayer(uri || null, (p) => {
    p.loop = false
    if (uri) p.play()
  })
  return (
    <Modal visible={!!uri} animationType="fade" transparent onRequestClose={onClose}>
      <View style={s.videoModalBg}>
        {!!uri && (
          <VideoView
            player={player}
            style={s.videoModalView}
            contentFit="contain"
            nativeControls
          />
        )}
        <TouchableOpacity style={s.videoModalClose} onPress={onClose}>
          <Ionicons name="close" size={28} color="#fff" />
        </TouchableOpacity>
      </View>
    </Modal>
  )
}

const MessageStatus = memo(function MessageStatus({ message }) {
  if (message.status === 'failed') return <Ionicons name="alert-circle" size={14} color="#ef4444" />
  if (message.status === 'sending') return <Ionicons name="time-outline" size={14} color="#71717a" />
  if (message.is_read) return <Ionicons name="eye" size={14} color="#a3e635" />
  if (message.delivered_at) return <Ionicons name="checkmark-done" size={14} color="#71717a" />
  return <Ionicons name="checkmark" size={14} color="#71717a" />
})

const MessageItem = memo(function MessageItem({
  item, isMe, showDate, onLongPress, onPressFailed, onOpenImage, onOpenVideo,
}) {
  const deleted = !!item.deleted_at
  const failed = item.status === 'failed'
  
  // Очищаем невидимый символ-заглушку, чтобы не отображалась пустая строка
  const cleanText = item.content === NBSP ? '' : (item.content || '')
  const hasText = cleanText.trim().length > 0
  const hasMedia = !!(item.image_url || item.video_url)

  return (
    <View>
      {showDate && (
        <View style={s.dateWrap}>
          <Text style={s.dateText}>{formatDayLabel(item.created_at)}</Text>
        </View>
      )}
      <View style={[s.msgWrapper, isMe ? s.myWrapper : s.theirWrapper]}>
        <Pressable
          onPress={failed ? () => onPressFailed(item) : undefined}
          onLongPress={isMe && !deleted && !item.local ? () => onLongPress(item) : undefined}
          delayLongPress={350}
          style={[
            s.msgBubble,
            isMe ? s.myMsg : s.theirMsg,
            deleted && s.deletedMsg,
            failed && s.failedMsg,
            hasMedia && s.mediaBubble,
          ]}
        >
          {deleted ? (
            <Text style={s.deletedText}>Сообщение удалено</Text>
          ) : (
            <>
              {!!item.image_url && (
                <TouchableOpacity activeOpacity={0.85} onPress={() => onOpenImage(item.image_url)}>
                  <Image source={{ uri: item.image_url }} style={s.chatImage} resizeMode="cover" />
                </TouchableOpacity>
              )}
              {!!item.video_url && (
                <TouchableOpacity activeOpacity={0.85} onPress={() => onOpenVideo(item.video_url)} style={s.videoBox}>
                  <Ionicons name="videocam" size={30} color="#a3e635" />
                  <Text style={s.videoLabel}>Видео</Text>
                  <View style={s.videoPlay}>
                    <Ionicons name="play" size={18} color="#000" />
                  </View>
                </TouchableOpacity>
              )}
              {hasText && (
                <Text selectable style={[s.msgText, isMe ? s.myMsgText : s.theirMsgText, hasMedia && { marginTop: 8 }]}>
                  {cleanText}
                </Text>
              )}
            </>
          )}
        </Pressable>
        <View style={s.metaRow}>
          <Text style={s.timeText}>{formatTime(item.created_at)}</Text>
          {isMe && !deleted && <MessageStatus message={item} />}
        </View>
      </View>
    </View>
  )
})

export default function ChatRoomScreen({ route, navigation }) {
  const { userId, username } = route.params || {}
  const { user } = useAuth()
  const myId = user?.id
  const insets = useSafeAreaInsets()

  const validPeer = !!myId && isUuid(userId) && userId !== myId
  const { isBlocked, busy: blockBusy, block, unblock } = useBlock(validPeer ? userId : null)

  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [peerTyping, setPeerTyping] = useState(false)
  const [kbVisible, setKbVisible] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [viewerUri, setViewerUri] = useState(null)
  const [videoUri, setVideoUri] = useState(null)

  const listRef = useRef(null)
  const mounted = useRef(true)
  const appActive = useRef(AppState.currentState === 'active')
  const initialLoaded = useRef(false)
  const messagesRef = useRef([])
  const loadingMoreRef = useRef(false)
  const typingChannel = useRef(null)
  const typingReady = useRef(false)
  const typingTimer = useRef(null)
  const lastTypingSent = useRef(0)

  useEffect(() => { messagesRef.current = messages }, [messages])
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const markRead = useCallback(async () => {
    if (!validPeer || !appActive.current) return
    const { error } = await supabase.rpc('mark_messages_read', { p_peer: userId })
    if (error || !mounted.current) return
    const now = new Date().toISOString()
    setMessages((prev) =>
      prev.some((m) => m.sender_id === userId && !m.is_read)
        ? prev.map((m) =>
            m.sender_id === userId && !m.is_read
              ? { ...m, is_read: true, delivered_at: m.delivered_at || now }
              : m
          )
        : prev
    )
  }, [validPeer, userId])

  const fetchLatest = useCallback(async () => {
    if (!validPeer) return
    try {
      const { data, error } = await supabase
        .from('messages')
        .select(COLS)
        .or(`and(sender_id.eq.${myId},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${myId})`)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE)

      if (!mounted.current) return
      if (error) { setLoadError(humanizeError(error)); return }
      setLoadError(null)
      if (!initialLoaded.current) {
        initialLoaded.current = true
        setHasMore(data.length === PAGE_SIZE)
      }
      setMessages((prev) => mergeMessages(prev, data))
      if (data.some((m) => m.sender_id === userId && !m.is_read && !m.deleted_at)) markRead()
    } catch (e) {
      if (mounted.current) setLoadError(humanizeError(e))
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [validPeer, myId, userId, markRead])

  const loadMore = useCallback(async () => {
    if (!validPeer || loadingMoreRef.current || !hasMore || loading) return
    const list = messagesRef.current
    let oldest = null
    for (let i = list.length - 1; i >= 0; i--) {
      if (!list[i].local) { oldest = list[i]; break }
    }
    if (!oldest) return

    loadingMoreRef.current = true
    setLoadingMore(true)
    try {
      const { data, error } = await supabase
        .from('messages')
        .select(COLS)
        .or(`and(sender_id.eq.${myId},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${myId})`)
        .lt('created_at', oldest.created_at)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE)
      if (!mounted.current) return
      if (!error && data) {
        setMessages((prev) => mergeMessages(prev, data))
        setHasMore(data.length === PAGE_SIZE)
      }
    } finally {
      loadingMoreRef.current = false
      if (mounted.current) setLoadingMore(false)
    }
  }, [validPeer, hasMore, loading, myId, userId])

  useEffect(() => {
    if (!validPeer) return
    const common = { schema: 'public', table: 'messages' }
    const channel = supabase
      .channel(uniqueChannel(`room:${myId}:${userId}`))
      .on('postgres_changes', { ...common, event: 'INSERT', filter: `receiver_id=eq.${myId}` }, ({ new: m }) => {
        if (!m || m.sender_id !== userId) return
        setPeerTyping(false)
        setMessages((prev) => mergeMessages(prev, [m]))
        markRead()
      })
      .on('postgres_changes', { ...common, event: 'UPDATE', filter: `sender_id=eq.${myId}` }, ({ new: m }) => {
        if (!m || m.receiver_id !== userId) return
        setMessages((prev) => patchMessage(prev, m))
      })
      .on('postgres_changes', { ...common, event: 'UPDATE', filter: `receiver_id=eq.${myId}` }, ({ new: m }) => {
        if (!m || m.sender_id !== userId) return
        setMessages((prev) => patchMessage(prev, m))
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') fetchLatest()
      })
    const fallback = setTimeout(fetchLatest, 4000)
    return () => { clearTimeout(fallback); supabase.removeChannel(channel) }
  }, [validPeer, myId, userId, fetchLatest, markRead])

  useEffect(() => {
    if (!validPeer) return
    const topic = `chat:${[myId, userId].sort().join(':')}`
    const channel = supabase
      .channel(topic, { config: { private: true, broadcast: { self: false } } })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (payload?.from !== userId) return
        setPeerTyping(true)
        clearTimeout(typingTimer.current)
        typingTimer.current = setTimeout(() => setPeerTyping(false), TYPING_TIMEOUT)
      })
      .subscribe((status) => { typingReady.current = status === 'SUBSCRIBED' })
    typingChannel.current = channel
    return () => {
      clearTimeout(typingTimer.current)
      typingReady.current = false
      typingChannel.current = null
      supabase.removeChannel(channel)
    }
  }, [validPeer, myId, userId])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      appActive.current = state === 'active'
      if (state === 'active') fetchLatest()
    })
    return () => sub.remove()
  }, [fetchLatest])

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const a = Keyboard.addListener(showEvt, () => setKbVisible(true))
    const b = Keyboard.addListener(hideEvt, () => setKbVisible(false))
    return () => { a.remove(); b.remove() }
  }, [])

  // ── ОТПРАВКА ЧЕРЕЗ RPC ──
  const doSend = useCallback(async (clientId, payload) => {
    try {
      // Подставляем NBSP, если текст пустой, чтобы обойти старое ограничение БД
      const safeContent = (payload.content && payload.content.trim().length > 0) 
        ? payload.content 
        : NBSP

      const { data, error } = await supabase.rpc('send_message', {
        p_sender_id: myId,
        p_receiver_id: userId,
        p_content: safeContent,
        p_image_url: payload.image_url ?? null,
        p_video_url: payload.video_url ?? null,
        p_client_id: clientId,
      })

      if (!mounted.current) return

      if (error) {
        console.warn('send_message RPC error:', error.code, error.message, error.details)
        if (error.code === '23505') {
          const { data: existing } = await supabase
            .from('messages')
            .select(COLS)
            .eq('sender_id', myId)
            .eq('client_id', clientId)
            .maybeSingle()
          if (existing && mounted.current) {
            setMessages((prev) => mergeMessages(prev, [existing]))
            return
          }
        }
        const errorText = /rate_limit/.test(error.message || '')
          ? humanizeError(error)
          : error.code === '42501'
            ? 'Сообщение не доставлено.'
            : humanizeError(error)
        setMessages((prev) =>
          prev.map((m) => (m.client_id === clientId ? { ...m, status: 'failed', errorText } : m))
        )
        return
      }

      const row = Array.isArray(data) ? data[0] : data
      if (row) setMessages((prev) => mergeMessages(prev, [row]))
    } catch (e) {
      if (!mounted.current) return
      console.warn('send_message RPC exception:', e)
      setMessages((prev) =>
        prev.map((m) =>
          m.client_id === clientId ? { ...m, status: 'failed', errorText: humanizeError(e) } : m
        )
      )
    }
  }, [myId, userId])

  const sendMessage = useCallback(() => {
    const content = text.trim()
    if (!content || !validPeer) return
    if (content.length > MAX_LEN) {
      Alert.alert('Слишком длинное сообщение', `Максимум ${MAX_LEN} символов.`)
      return
    }
    if (isBlocked) {
      Alert.alert('Пользователь заблокирован', 'Разблокируйте его, чтобы писать сообщения.')
      return
    }

    setText('')
    const clientId = makeClientId()
    setMessages((prev) => [
      {
        id: `temp-${clientId}`,
        client_id: clientId,
        sender_id: myId,
        receiver_id: userId,
        content,
        image_url: null,
        video_url: null,
        is_read: false,
        delivered_at: null,
        deleted_at: null,
        created_at: new Date().toISOString(),
        local: true,
        status: 'sending',
      },
      ...prev,
    ])
    listRef.current?.scrollToOffset({ offset: 0, animated: true })
    doSend(clientId, { content })
  }, [text, validPeer, isBlocked, myId, userId, doSend])

  const pickMedia = useCallback(async () => {
    if (!validPeer || uploading) return
    if (isBlocked) {
      Alert.alert('Пользователь заблокирован', 'Разблокируйте его, чтобы отправлять медиа.')
      return
    }
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        quality: 0.8,
      })
      if (res.canceled || !res.assets?.[0]) return

      const asset = res.assets[0]
      const isVideo = asset.type === 'video' || (asset.mimeType || '').startsWith('video')
      const caption = text.trim()
      // Если подписи нет — используем NBSP для БД, но в UI покажем без него
      const safeCaption = caption || NBSP

      setText('')
      setUploading(true)

      let url = null
      try {
        url = isVideo
          ? await uploadVideo(MEDIA_BUCKET, asset.uri, myId)
          : await uploadImage(MEDIA_BUCKET, asset.uri, myId)
      } catch (e) {
        setText(caption)
        setUploading(false)
        Alert.alert('Ошибка загрузки', humanizeError(e))
        return
      }

      const clientId = makeClientId()
      const payload = {
        content: safeCaption,
        image_url: isVideo ? null : url,
        video_url: isVideo ? url : null,
      }

      setMessages((prev) => [
        {
          id: `temp-${clientId}`,
          client_id: clientId,
          sender_id: myId,
          receiver_id: userId,
          ...payload,
          is_read: false,
          delivered_at: null,
          deleted_at: null,
          created_at: new Date().toISOString(),
          local: true,
          status: 'sending',
        },
        ...prev,
      ])
      listRef.current?.scrollToOffset({ offset: 0, animated: true })
      await doSend(clientId, payload)
      setUploading(false)
    } catch (e) {
      setUploading(false)
      Alert.alert('Ошибка', humanizeError(e))
    }
  }, [validPeer, uploading, isBlocked, text, myId, userId, doSend])

  const onChangeText = useCallback((t) => {
    setText(t)
    const now = Date.now()
    if (t.length > 0 && typingReady.current && now - lastTypingSent.current > TYPING_THROTTLE) {
      lastTypingSent.current = now
      Promise.resolve(
        typingChannel.current?.send({ type: 'broadcast', event: 'typing', payload: { from: myId } })
      ).catch(() => {})
    }
  }, [myId])

  const onPressFailed = useCallback((m) => {
    Alert.alert('Сообщение не отправлено', m.errorText || 'Проверьте соединение.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () => setMessages((prev) => prev.filter((x) => x.id !== m.id)),
      },
      {
        text: 'Повторить',
        onPress: () => {
          setMessages((prev) =>
            prev.map((x) => (x.id === m.id ? { ...x, status: 'sending', errorText: undefined } : x))
          )
          doSend(m.client_id, {
            content: m.content || NBSP,
            image_url: m.image_url,
            video_url: m.video_url,
          })
        },
      },
    ])
  }, [doSend])

  const onLongPress = useCallback((m) => {
    Alert.alert('Удалить сообщение?', 'Оно исчезнет у обоих участников.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.rpc('delete_message', { p_id: m.id })
          if (error) { Alert.alert('Ошибка', humanizeError(error)); return }
          setMessages((prev) =>
            prev.map((x) => (x.id === m.id ? { ...x, deleted_at: new Date().toISOString(), content: '' } : x))
          )
        },
      },
    ])
  }, [])

  const confirmBlock = () =>
    Alert.alert(
      `Заблокировать @${username || 'пользователя'}?`,
      'Вы не сможете обмениваться сообщениями, пока не разблокируете его.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Заблокировать',
          style: 'destructive',
          onPress: async () => { try { await block() } catch (e) { Alert.alert('Ошибка', humanizeError(e)) } },
        },
      ]
    )

  const handleUnblock = async () => {
    try { await unblock() } catch (e) { Alert.alert('Ошибка', humanizeError(e)) }
  }

  const openMenu = () =>
    Alert.alert(`@${username || 'Пользователь'}`, undefined, [
      { text: 'Открыть профиль', onPress: () => navigation.navigate('UserProfile', { userId }) },
      isBlocked
        ? { text: 'Разблокировать', onPress: handleUnblock }
        : { text: 'Заблокировать', style: 'destructive', onPress: confirmBlock },
      { text: 'Отмена', style: 'cancel' },
    ])

  const keyExtractor = useCallback((item) => String(item.id), [])

  const renderItem = useCallback(({ item, index }) => {
    const older = messages[index + 1]
    const showDate = !older || !isSameDay(older.created_at, item.created_at)
    return (
      <MessageItem
        item={item}
        isMe={item.sender_id === myId}
        showDate={showDate}
        onLongPress={onLongPress}
        onPressFailed={onPressFailed}
        onOpenImage={setViewerUri}
        onOpenVideo={setVideoUri}
      />
    )
  }, [messages, myId, onLongPress, onPressFailed])

  if (!validPeer) {
    return (
      <View style={[s.container, s.center]}>
        <Ionicons name="alert-circle-outline" size={48} color="#52525b" />
        <Text style={s.stateText}>Не удалось открыть чат</Text>
        <TouchableOpacity style={s.retryBtn} onPress={() => navigation.goBack()}>
          <Text style={s.retryText}>Назад</Text>
        </TouchableOpacity>
      </View>
    )
  }

  const bottomPad = kbVisible ? 10 : Math.max(insets.bottom, 10)
  const canSend = text.trim().length > 0 && !uploading

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[s.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.iconBtn} accessibilityLabel="Назад">
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity
          style={s.headerCenter}
          activeOpacity={0.7}
          onPress={() => navigation.navigate('UserProfile', { userId })}
        >
          <Text style={s.headerTitle} numberOfLines={1}>@{username || 'Пользователь'}</Text>
          {peerTyping && <Text style={s.typingText}>печатает…</Text>}
        </TouchableOpacity>
        <TouchableOpacity onPress={openMenu} style={s.iconBtn} accessibilityLabel="Меню чата">
          <Ionicons name="ellipsis-vertical" size={22} color="#fff" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator size="large" color="#a3e635" /></View>
      ) : loadError && messages.length === 0 ? (
        <View style={s.center}>
          <Ionicons name="cloud-offline-outline" size={48} color="#52525b" />
          <Text style={s.stateText}>{loadError}</Text>
          <TouchableOpacity style={s.retryBtn} onPress={() => { setLoading(true); fetchLatest() }}>
            <Text style={s.retryText}>Повторить</Text>
          </TouchableOpacity>
        </View>
      ) : messages.length === 0 ? (
        <View style={s.center}>
          <Ionicons name="chatbubbles-outline" size={48} color="#27272a" />
          <Text style={s.stateText}>Напишите первое сообщение</Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          inverted
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          contentContainerStyle={s.listContent}
          keyboardShouldPersistTaps="handled"
          onEndReached={loadMore}
          onEndReachedThreshold={0.3}
          initialNumToRender={20}
          maxToRenderPerBatch={10}
          windowSize={11}
          ListFooterComponent={loadingMore ? <ActivityIndicator style={{ marginVertical: 12 }} color="#a3e635" /> : null}
        />
      )}

      {isBlocked ? (
        <View style={[s.blockedBar, { paddingBottom: bottomPad }]}>
          <Text style={s.blockedText}>Вы заблокировали этого пользователя</Text>
          <TouchableOpacity onPress={handleUnblock} disabled={blockBusy}>
            <Text style={s.unblockText}>Разблокировать</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={[s.inputRow, { paddingBottom: bottomPad }]}>
          <TouchableOpacity style={s.attachBtn} onPress={pickMedia} disabled={uploading} accessibilityLabel="Прикрепить">
            {uploading ? (
              <ActivityIndicator size="small" color="#a3e635" />
            ) : (
              <Ionicons name="attach" size={24} color="#a3e635" />
            )}
          </TouchableOpacity>
          <View style={s.inputWrap}>
            <TextInput
              style={s.input}
              placeholder="Сообщение..."
              placeholderTextColor="#666"
              value={text}
              onChangeText={onChangeText}
              maxLength={MAX_LEN}
              multiline
              onKeyPress={(e) => {
                if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
                  e.preventDefault()
                  sendMessage()
                }
              }}
            />
            {text.length > MAX_LEN * 0.9 && (
              <Text style={s.counter}>{text.length}/{MAX_LEN}</Text>
            )}
          </View>
          <TouchableOpacity
            style={[s.sendBtn, !canSend && s.sendBtnDisabled]}
            onPress={sendMessage}
            disabled={!canSend}
            accessibilityLabel="Отправить"
          >
            <Ionicons name="send" size={20} color="#000" />
          </TouchableOpacity>
        </View>
      )}

      <DialogHost />
      <ImageViewer visible={!!viewerUri} uri={viewerUri || ''} onClose={() => setViewerUri(null)} />
      <VideoModal uri={videoUri} onClose={() => setVideoUri(null)} />
    </KeyboardAvoidingView>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  stateText: { color: '#71717a', marginTop: 12, textAlign: 'center', fontSize: 15 },
  retryBtn: { marginTop: 16, backgroundColor: '#a3e635', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20 },
  retryText: { color: '#000', fontWeight: 'bold' },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 8, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: '#18181b', backgroundColor: '#09090b',
  },
  iconBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  headerCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  typingText: { color: '#a3e635', fontSize: 12, marginTop: 2 },

  listContent: { padding: 16, width: '100%', maxWidth: 820, alignSelf: 'center' },
  dateWrap: { alignItems: 'center', marginVertical: 12 },
  dateText: {
    color: '#71717a', fontSize: 12, backgroundColor: '#18181b',
    paddingHorizontal: 12, paddingVertical: 4, borderRadius: 10, overflow: 'hidden',
  },

  msgWrapper: { marginBottom: 12, flexDirection: 'column' },
  myWrapper: { alignItems: 'flex-end' },
  theirWrapper: { alignItems: 'flex-start' },
  msgBubble: { maxWidth: '80%', padding: 12, borderRadius: 16 },
  mediaBubble: { padding: 6 },
  myMsg: { backgroundColor: '#a3e635', borderBottomRightRadius: 4 },
  theirMsg: { backgroundColor: '#27272a', borderBottomLeftRadius: 4 },
  deletedMsg: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#27272a' },
  failedMsg: { opacity: 0.6, borderWidth: 1, borderColor: '#ef4444' },
  msgText: { fontSize: 15, lineHeight: 20 },
  myMsgText: { color: '#000' },
  theirMsgText: { color: '#fff' },
  deletedText: { color: '#71717a', fontSize: 14, fontStyle: 'italic' },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 4 },
  timeText: { color: '#52525b', fontSize: 11 },

  chatImage: { width: 220, height: 220, borderRadius: 12, backgroundColor: '#18181b' },
  videoBox: {
    width: 220, height: 140, borderRadius: 12, backgroundColor: '#18181b',
    justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#27272a',
  },
  videoLabel: { color: '#e4e4e7', fontSize: 13, marginTop: 6, fontWeight: '600' },
  videoPlay: {
    position: 'absolute', width: 40, height: 40, borderRadius: 20, backgroundColor: '#a3e635',
    justifyContent: 'center', alignItems: 'center', paddingLeft: 2,
  },

  inputRow: {
    flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12, paddingTop: 10,
    borderTopWidth: 1, borderTopColor: '#18181b', backgroundColor: '#09090b',
  },
  attachBtn: { width: 40, height: 44, justifyContent: 'center', alignItems: 'center', marginRight: 4 },
  inputWrap: { flex: 1 },
  input: {
    backgroundColor: '#18181b', borderRadius: 20, color: '#fff',
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 15, maxHeight: 100,
  },
  counter: { color: '#71717a', fontSize: 11, textAlign: 'right', marginTop: 2, marginRight: 8 },
  sendBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#a3e635',
    justifyContent: 'center', alignItems: 'center', marginLeft: 8,
  },
  sendBtnDisabled: { opacity: 0.35 },

  blockedBar: {
    alignItems: 'center', paddingTop: 14, gap: 6,
    borderTopWidth: 1, borderTopColor: '#18181b', backgroundColor: '#09090b',
  },
  blockedText: { color: '#a1a1aa', fontSize: 14 },
  unblockText: { color: '#a3e635', fontSize: 15, fontWeight: 'bold' },

  videoModalBg: { flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' },
  videoModalView: { width: '100%', height: '100%' },
  videoModalClose: {
    position: 'absolute', top: 50, right: 20, width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center',
  },
})