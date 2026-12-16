import { useState, useEffect, useCallback, useRef } from 'react'
import {
  View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, Image, Alert,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { formatChatTime, humanizeError } from '../lib/utils'

export default function CommentsScreen({ route, navigation }) {
  const { postId } = route.params || {}
  const { user, profile } = useAuth()
  const insets = useSafeAreaInsets()

  const [comments, setComments] = useState([])
  const [loading, setLoading] = useState(true)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const inputRef = useRef(null)

  const loadComments = useCallback(async () => {
    if (!postId) return
    try {
      const { data, error } = await supabase
        .from('comments')
        .select('id, content, created_at, author_id, profiles:author_id(username, avatar_url)')
        .eq('post_id', postId)
        .order('created_at', { ascending: true }) // Старые сверху, новые снизу

      if (error) throw error
      setComments(data || [])
    } catch (e) {
      Alert.alert('Ошибка', humanizeError(e))
    } finally {
      setLoading(false)
    }
  }, [postId])

  useEffect(() => { loadComments() }, [loadComments])

  const sendComment = async () => {
    const content = text.trim()
    if (!content || sending) return
    if (content.length > 1000) return Alert.alert('Слишком длинно', 'Максимум 1000 символов.')

    setSending(true)
    const tempId = `temp-${Date.now()}`
    
    // Оптимистичное добавление на экран (чтобы казалось мгновенным)
    const newComment = {
      id: tempId,
      content,
      created_at: new Date().toISOString(),
      author_id: user.id,
      profiles: { username: profile?.username, avatar_url: profile?.avatar_url },
      local: true,
    }
    setComments((prev) => [...prev, newComment])
    setText('')
    inputRef.current?.focus()

    try {
      const { data, error } = await supabase
        .from('comments')
        .insert({ post_id: postId, author_id: user.id, content })
        .select('id, content, created_at, author_id, profiles:author_id(username, avatar_url)')
        .single()

      if (error) throw error
      
      // Заменяем временный комментарий на реальный из базы
      setComments((prev) => prev.map(c => c.id === tempId ? data : c))
    } catch (e) {
      // Если ошибка — убираем временный
      setComments((prev) => prev.filter(c => c.id !== tempId))
      Alert.alert('Ошибка', humanizeError(e))
      setText(content) // Возвращаем текст в инпут
    } finally {
      setSending(false)
    }
  }

  const deleteComment = (comment) => {
    Alert.alert('Удалить комментарий?', undefined, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          setComments((prev) => prev.filter(c => c.id !== comment.id)) // Оптимистично удаляем
          const { error } = await supabase.from('comments').delete().eq('id', comment.id).eq('author_id', user.id)
          if (error) {
            Alert.alert('Ошибка', humanizeError(error))
            loadComments() // Если ошибка — возвращаем как было
          }
        },
      },
    ])
  }

  const renderItem = ({ item }) => {
    const isMe = item.author_id === user?.id
    return (
      <View style={s.commentRow}>
        {item.profiles?.avatar_url ? (
          <Image source={{ uri: item.profiles.avatar_url }} style={s.avatar} />
        ) : (
          <View style={s.avatarPlaceholder}>
            <Text style={s.avatarLetter}>{item.profiles?.username?.[0]?.toUpperCase() || '?'}</Text>
          </View>
        )}
        
        <View style={s.commentBody}>
          <View style={s.commentHeader}>
            <Text style={s.username}>@{item.profiles?.username}</Text>
            <Text style={s.time}>{formatChatTime(item.created_at)}</Text>
          </View>
          <Text style={s.commentText}>{item.content}</Text>
        </View>

        {isMe && !item.local && (
          <TouchableOpacity style={s.deleteBtn} onPress={() => deleteComment(item)}>
            <Ionicons name="trash-outline" size={16} color="#ef4444" />
          </TouchableOpacity>
        )}
      </View>
    )
  }

  return (
    <KeyboardAvoidingView 
      style={s.container} 
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
    >
      <View style={[s.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.iconBtn}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Комментарии</Text>
        <View style={s.iconBtn} />
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator size="large" color="#a3e635" /></View>
      ) : (
        <FlatList
          data={comments}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={s.listContent}
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Ionicons name="chatbubble-outline" size={48} color="#27272a" />
              <Text style={s.emptyText}>Пока нет комментариев. Будь первым!</Text>
            </View>
          }
        />
      )}

      <View style={[s.inputBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <TextInput
          ref={inputRef}
          style={s.input}
          placeholder="Написать комментарий..."
          placeholderTextColor="#71717a"
          value={text}
          onChangeText={setText}
          multiline
          maxLength={1000}
        />
        <TouchableOpacity 
          style={[s.sendBtn, !text.trim() && { opacity: 0.5 }]} 
          onPress={sendComment}
          disabled={!text.trim() || sending}
        >
          {sending ? <ActivityIndicator size="small" color="#000" /> : <Ionicons name="arrow-up" size={20} color="#000" />}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#18181b',
  },
  iconBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  
  listContent: { padding: 16, paddingBottom: 20 },
  commentRow: { flexDirection: 'row', marginBottom: 16, alignItems: 'flex-start' },
  avatar: { width: 36, height: 36, borderRadius: 18, marginRight: 12 },
  avatarPlaceholder: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#27272a',
    justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  avatarLetter: { color: '#fff', fontWeight: 'bold' },
  commentBody: { flex: 1 },
  commentHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  username: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  time: { color: '#71717a', fontSize: 12 },
  commentText: { color: '#e4e4e7', fontSize: 15, lineHeight: 20 },
  deleteBtn: { padding: 4, marginLeft: 8 },

  emptyBox: { alignItems: 'center', marginTop: 60 },
  emptyText: { color: '#71717a', marginTop: 12, fontSize: 15 },

  inputBar: {
    flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12, paddingTop: 10,
    borderTopWidth: 1, borderTopColor: '#18181b', backgroundColor: '#09090b',
  },
  input: {
    flex: 1, backgroundColor: '#18181b', borderRadius: 20, color: '#fff',
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 15, maxHeight: 100,
  },
  sendBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#a3e635',
    justifyContent: 'center', alignItems: 'center', marginLeft: 8,
  },
})