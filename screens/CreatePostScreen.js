import { useState } from 'react'
import {
  View, TextInput, Text, Image, Alert, StyleSheet,
  TouchableOpacity, KeyboardAvoidingView, Platform,
  TouchableWithoutFeedback, Keyboard, ActivityIndicator,
} from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { uploadImage } from '../lib/uploadImage'
import { humanizeError } from '../lib/utils'

const MAX_LEN = 1000

export default function CreatePostScreen({ navigation }) {
  const { user, profile } = useAuth()
  const insets = useSafeAreaInsets()
  const [content, setContent] = useState('')
  const [image, setImage] = useState(null)
  const [busy, setBusy] = useState(false)

  const hasDraft = content.trim().length > 0 || !!image
  const canPublish = hasDraft && !busy

  const pickImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!perm.granted) return Alert.alert('Нет доступа', 'Разрешите доступ к галерее в настройках.')
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 })
      if (!res.canceled && res.assets?.[0]?.uri) setImage(res.assets[0].uri)
    } catch (e) {
      Alert.alert('Ошибка', humanizeError(e))
    }
  }

  const cancel = () => {
    if (busy) return
    if (!hasDraft) return navigation.goBack()
    Alert.alert('Отменить пост?', 'Введённый текст и фото будут потеряны.', [
      { text: 'Продолжить', style: 'cancel' },
      { text: 'Отменить', style: 'destructive', onPress: () => navigation.goBack() },
    ])
  }

  const submit = async () => {
    if (busy) return
    if (!hasDraft) return Alert.alert('Пусто', 'Напиши текст или прикрепи фото')
    if (content.length > MAX_LEN) return Alert.alert('Слишком длинно', `Максимум ${MAX_LEN} символов.`)

    setBusy(true)
    try {
      let imageUrl = null
      if (image) imageUrl = await uploadImage('posts', image, user.id)

      const { error } = await supabase.from('posts').insert({
        author_id: user.id,
        content: content.trim() || null,
        image_url: imageUrl,
      })
      if (error) throw error
      navigation.goBack()
    } catch (e) {
      Alert.alert('Ошибка', humanizeError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#09090b' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={[s.container, { paddingTop: Platform.OS === 'android' ? insets.top + 8 : 16, paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={s.header}>
            <TouchableOpacity onPress={cancel} style={s.cancelBtn}>
              <Text style={s.cancelText}>Отмена</Text>
            </TouchableOpacity>
            <Text style={s.title}>Новый пост</Text>
            <TouchableOpacity
              onPress={submit}
              disabled={!canPublish}
              style={[s.publishBtn, !canPublish && { opacity: 0.4 }]}
            >
              {busy ? <ActivityIndicator size="small" color="#000" /> : <Text style={s.publishText}>Опубликовать</Text>}
            </TouchableOpacity>
          </View>

          <View style={s.inputRow}>
            <View style={s.avatarGlow}>
              {profile?.avatar_url ? (
                <Image source={{ uri: profile.avatar_url }} style={s.miniAvatar} />
              ) : (
                <Text style={s.avatarLetter}>{profile?.username?.[0]?.toUpperCase() || 'U'}</Text>
              )}
            </View>
            <TextInput
              style={s.input}
              placeholder="Что у тебя происходит?"
              placeholderTextColor="#666"
              multiline
              maxLength={MAX_LEN}
              value={content}
              onChangeText={setContent}
              editable={!busy}
              autoFocus
            />
          </View>

          {content.length > MAX_LEN * 0.8 && (
            <Text style={s.counter}>{content.length}/{MAX_LEN}</Text>
          )}

          {image && (
            <View style={s.previewContainer}>
              <Image source={{ uri: image }} style={s.preview} />
              <TouchableOpacity style={s.removeImageBtn} onPress={() => setImage(null)} disabled={busy}>
                <Ionicons name="close" size={20} color="#fff" />
              </TouchableOpacity>
            </View>
          )}

          <View style={s.bottomBar}>
            <TouchableOpacity style={s.photoBtn} onPress={pickImage} disabled={busy}>
              <Ionicons name="image-outline" size={22} color="#a3e635" />
              <Text style={s.photoBtnText}>{image ? 'Заменить фото' : 'Добавить фото'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableWithoutFeedback>
    </KeyboardAvoidingView>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16, backgroundColor: '#09090b' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, marginTop: 10 },
  title: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  cancelBtn: { padding: 8 },
  cancelText: { color: '#a1a1aa', fontSize: 16 },
  publishBtn: { backgroundColor: '#a3e635', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, minWidth: 110, alignItems: 'center' },
  publishText: { color: '#000', fontWeight: 'bold', fontSize: 14 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-start' },
  avatarGlow: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center',
    borderWidth: 2, borderColor: '#a3e635', shadowColor: '#a3e635', shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5, shadowRadius: 8, elevation: 5, marginRight: 12, marginTop: 8,
  },
  miniAvatar: { width: 40, height: 40, borderRadius: 20 },
  avatarLetter: { color: '#fff', fontWeight: 'bold', fontSize: 18 },
  input: { flex: 1, color: '#fff', fontSize: 18, minHeight: 120, textAlignVertical: 'top', marginTop: 8 },
  counter: { color: '#71717a', fontSize: 12, textAlign: 'right', marginTop: 4 },
  previewContainer: { position: 'relative', marginTop: 16, marginBottom: 20 },
  preview: { width: '100%', height: 250, borderRadius: 16, resizeMode: 'cover' },
  removeImageBtn: {
    position: 'absolute', top: 10, right: 10, backgroundColor: 'rgba(0,0,0,0.6)',
    width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
  },
  bottomBar: { marginTop: 'auto', flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#27272a', paddingTop: 16 },
  photoBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(163, 230, 53, 0.1)',
    borderWidth: 1, borderColor: 'rgba(163, 230, 53, 0.3)', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12,
  },
  photoBtnText: { color: '#a3e635', fontWeight: '600', fontSize: 15 },
})