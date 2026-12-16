import { useState, useEffect, useCallback } from 'react'
import { Modal, View, Text, TextInput, FlatList, Pressable, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { uniqueChannel, formatTime, humanizeError } from '../lib/utils'

function Sheet({ title, onClose, children }) {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.bg} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[s.sheet, { marginTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
          <View style={s.row}>
            <Text style={s.title} numberOfLines={1}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={12}><Text style={s.link}>Закрыть</Text></Pressable>
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

export function NewGroup({ friends, onClose, onCreated }) {
  const [name, setName] = useState('')
  const [picked, setPicked] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = name.trim() && picked.length > 0 && !busy
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  const create = async () => {
    setBusy(true)
    const { data, error: err } = await supabase.rpc('create_group', { p_name: name.trim(), p_members: picked })
    setBusy(false)
    if (err) return setError(/only_contacts/.test(err.message) ? 'Добавить можно только тех, кто вам писал.' : humanizeError(err))
    onCreated({ id: data, name: name.trim() })
  }

  return (
    <Sheet title="Новая беседа" onClose={onClose}>
      <TextInput style={s.input} placeholder="Название" placeholderTextColor="#71717a" value={name} onChangeText={setName} maxLength={50} />
      <FlatList
        data={friends}
        keyExtractor={(f) => f.peer_id}
        extraData={picked}
        ListEmptyComponent={<Text style={s.muted}>Сначала начните переписку с друзьями</Text>}
        renderItem={({ item }) => (
          <Pressable style={s.friend} onPress={() => toggle(item.peer_id)}>
            <Text style={s.text}>@{item.username}</Text>
            <Text style={s.link}>{picked.includes(item.peer_id) ? '✓' : 'Добавить'}</Text>
          </Pressable>
        )}
      />
      {!!error && <Text style={s.error}>{error}</Text>}
      <Pressable style={[s.button, !ready && { opacity: 0.4 }]} disabled={!ready} onPress={create}>
        <Text style={s.buttonText}>Создать беседу</Text>
      </Pressable>
    </Sheet>
  )
}

export function GroupChat({ group, myId, onClose }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('group_messages')
      .select('id, sender_id, content, created_at, profiles(username)')
      .eq('group_id', group.id).order('id', { ascending: false }).limit(100)
    if (err) setError(humanizeError(err))
    else { setError(''); setMessages(data) }
  }, [group.id])

  useEffect(() => {
    load()
    const channel = supabase.channel(uniqueChannel(`group:${group.id}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_messages', filter: `group_id=eq.${group.id}` }, load)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [group.id, load])

  const send = async () => {
    const content = text.trim()
    if (!content) return
    setText('')
    const { error: err } = await supabase.from('group_messages').insert({ group_id: group.id, content })
    if (err) { setText(content); setError(humanizeError(err)) } else load()
  }

  return (
    <Sheet title={group.name} onClose={onClose}>
      <FlatList
        inverted
        data={messages}
        keyExtractor={(m) => String(m.id)}
        renderItem={({ item }) => {
          const mine = item.sender_id === myId
          return (
            <View style={[s.bubble, mine && s.mine]}>
              {!mine && <Text style={s.link}>@{item.profiles?.username}</Text>}
              <Text selectable style={[s.text, mine && { color: '#000' }]}>{item.content}</Text>
              <Text style={[s.time, mine && { color: '#3f6212' }]}>{formatTime(item.created_at)}</Text>
            </View>
          )
        }}
      />
      {!!error && <Text style={s.error}>{error}</Text>}
      <View style={s.row}>
        <TextInput
          style={[s.input, { flex: 1 }]} placeholder="Сообщение..." placeholderTextColor="#71717a"
          value={text} onChangeText={setText} maxLength={2000} onSubmitEditing={send} blurOnSubmit={false}
        />
        <Pressable style={s.button} onPress={send}><Text style={s.buttonText}>Отправить</Text></Pressable>
      </View>
    </Sheet>
  )
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center' },
  sheet: { flex: 1, width: '100%', maxWidth: 560, backgroundColor: '#09090b', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { color: '#fff', fontSize: 20, fontWeight: 'bold', flex: 1 },
  link: { color: '#a3e635', fontWeight: '600' },
  input: { backgroundColor: '#18181b', borderRadius: 20, color: '#fff', paddingHorizontal: 16, paddingVertical: 12, fontSize: 15 },
  friend: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14 },
  text: { color: '#fff', fontSize: 15 },
  muted: { color: '#71717a', textAlign: 'center', padding: 24 },
  error: { color: '#f87171' },
  button: { backgroundColor: '#a3e635', borderRadius: 20, paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center' },
  buttonText: { color: '#000', fontWeight: 'bold' },
  bubble: { alignSelf: 'flex-start', maxWidth: '80%', backgroundColor: '#27272a', borderRadius: 16, padding: 10, marginBottom: 8 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#a3e635' },
  time: { color: '#a1a1aa', fontSize: 11, alignSelf: 'flex-end' },
})