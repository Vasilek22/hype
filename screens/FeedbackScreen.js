import { useState } from 'react'
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Alert,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { humanizeError } from '../lib/utils'

const NEON = '#a3e635'
const CATS = [
  { key: 'bug',   label: 'Баг',    icon: 'bug-outline' },
  { key: 'idea',  label: 'Идея',   icon: 'bulb-outline' },
  { key: 'other', label: 'Другое', icon: 'ellipsis-horizontal-outline' },
]

export default function FeedbackScreen({ navigation }) {
  const insets = useSafeAreaInsets()
  const { user } = useAuth()                       // 👈 берём user
  const [cat, setCat] = useState('idea')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!user?.id) {
      return Alert.alert('Не авторизован', 'Войдите в аккаунт, чтобы отправить сообщение.')
    }

    const content = text.trim()
    if (content.length < 3) {
      return Alert.alert('Слишком коротко', 'Опишите подробнее — минимум 3 символа.')
    }
    if (content.length > 1000) {
      return Alert.alert('Слишком длинно', 'Максимум 1000 символов.')
    }

    setBusy(true)
    try {
      const { error } = await supabase
        .from('feedback')
        .insert({
          user_id: user.id,      // 👈 ЯВНО передаём user_id
          category: cat,
          content,
        })
      if (error) {
        console.warn('feedback insert error:', error.code, error.message, error.details)
        throw error
      }
      Alert.alert(
        'Спасибо!',
        'Ваше сообщение отправлено. Мы обязательно прочитаем.',
        [{ text: 'OK', onPress: () => navigation.goBack() }]
      )
    } catch (e) {
      Alert.alert('Ошибка', humanizeError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[s.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.iconBtn}>
          <Ionicons name="close" size={26} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Обратная связь</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Text style={s.label}>Что рассказать?</Text>
        <View style={s.catRow}>
          {CATS.map(c => (
            <TouchableOpacity
              key={c.key}
              style={[s.catChip, cat === c.key && s.catChipActive]}
              onPress={() => setCat(c.key)}
              activeOpacity={0.8}
            >
              <Ionicons name={c.icon} size={16} color={cat === c.key ? '#000' : '#a1a1aa'} />
              <Text style={[s.catText, cat === c.key && { color: '#000' }]}>{c.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={s.label}>Опишите подробнее</Text>
        <TextInput
          style={s.input}
          placeholder="Что улучшить, что починить, что добавить?"
          placeholderTextColor="#666"
          multiline
          maxLength={1000}
          value={text}
          onChangeText={setText}
          textAlignVertical="top"
        />
        <Text style={s.counter}>{text.length}/1000</Text>

        <TouchableOpacity
          style={[s.btn, busy && { opacity: 0.6 }]}
          onPress={submit}
          disabled={busy}
        >
          {busy ? <ActivityIndicator color="#000" /> : <Text style={s.btnText}>Отправить</Text>}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#09090b' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 8, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: '#18181b',
  },
  iconBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },

  body: { padding: 16, paddingBottom: 40 },
  label: { color: '#a1a1aa', fontSize: 13, marginBottom: 8, marginTop: 12, fontWeight: '600' },

  catRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  catChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14,
    backgroundColor: '#18181b', borderWidth: 1, borderColor: '#27272a',
  },
  catChipActive: { backgroundColor: NEON, borderColor: NEON },
  catText: { color: '#a1a1aa', fontWeight: '600', fontSize: 13 },

  input: {
    backgroundColor: '#18181b', color: '#fff', borderRadius: 14, padding: 14,
    fontSize: 15, minHeight: 140, borderWidth: 1, borderColor: '#27272a',
    textAlignVertical: 'top',
  },
  counter: { color: '#52525b', fontSize: 11, textAlign: 'right', marginTop: 4, marginBottom: 16 },
  btn: { backgroundColor: NEON, padding: 16, borderRadius: 14, alignItems: 'center' },
  btnText: { color: '#000', fontWeight: 'bold', fontSize: 16 },
})