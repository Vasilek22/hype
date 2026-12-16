import { useState } from 'react'
import {
  View, Text, TextInput, TouchableOpacity, Image, StyleSheet,
  ActivityIndicator, Alert, ScrollView, Platform,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons, FontAwesome5 } from '@expo/vector-icons' // 👈 Добавили FontAwesome5
import * as ImagePicker from 'expo-image-picker'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { uploadImage } from '../lib/uploadImage'
import { humanizeError } from '../lib/utils'

export default function EditProfileScreen({ navigation }) {
  const { user, profile, refreshProfile } = useAuth()
  const insets = useSafeAreaInsets()

  const [fullName, setFullName] = useState(profile?.full_name || '')
  const [username, setUsername] = useState(profile?.username || '')
  const [bio, setBio] = useState(profile?.bio || '')
  
  // 👇 Новые стейты для соцсетей 👇
  const [telegram, setTelegram] = useState(profile?.telegram || '')
  const [vk, setVk] = useState(profile?.vk || '')
  const [location, setLocation] = useState(profile?.location || '')
  
  // Состояния для картинок
  const [avatar, setAvatar] = useState(profile?.avatar_url || null)
  const [cover, setCover] = useState(profile?.cover_url || null)
  
  const [busy, setBusy] = useState(false)

  const pickAvatar = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    })
    if (!res.canceled) setAvatar(res.assets[0].uri)
  }

  const pickCover = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.8,
    })
    if (!res.canceled) setCover(res.assets[0].uri)
  }

  const saveProfile = async () => {
    if (busy) return
    setBusy(true)

    try {
      let avatarUrl = profile?.avatar_url
      let coverUrl = profile?.cover_url

      if (avatar && !avatar.startsWith('http')) {
        avatarUrl = await uploadImage('avatars', avatar, user.id)
      }
      if (cover && !cover.startsWith('http')) {
        coverUrl = await uploadImage('avatars', cover, user.id)
      }

      // 👇 Обновляем данные в таблице (добавили новые поля) 👇
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: fullName.trim(),
          username: username.trim(),
          bio: bio.trim(),
          avatar_url: avatarUrl,
          cover_url: coverUrl,
          telegram: telegram.trim(),
          vk: vk.trim(),
          location: location.trim(),
        })
        .eq('id', user.id)

      if (error) throw error

      await refreshProfile()
      navigation.goBack()
    } catch (e) {
      Alert.alert('Ошибка', humanizeError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} disabled={busy}>
          <Text style={s.cancelText}>Отмена</Text>
        </TouchableOpacity>
        <Text style={s.title}>Редактировать</Text>
        <TouchableOpacity onPress={saveProfile} disabled={busy}>
          {busy ? <ActivityIndicator color="#a3e635" /> : <Text style={s.saveText}>Сохранить</Text>}
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        {/* Обложка */}
        <TouchableOpacity style={s.coverWrap} onPress={pickCover} activeOpacity={0.8}>
          {cover ? (
            <Image source={{ uri: cover }} style={s.coverImg} />
          ) : (
            <View style={s.coverPlaceholder}>
              <Ionicons name="image-outline" size={32} color="#52525b" />
              <Text style={s.coverText}>Добавить фон</Text>
            </View>
          )}
          <View style={s.editBadge}>
            <Ionicons name="camera" size={16} color="#fff" />
          </View>
        </TouchableOpacity>

        {/* Аватарка */}
        <View style={s.avatarWrap}>
          <TouchableOpacity onPress={pickAvatar} style={s.avatarContainer}>
            {avatar ? (
              <Image source={{ uri: avatar }} style={s.avatar} />
            ) : (
              <View style={s.avatarPlaceholder}>
                <Text style={s.avatarLetter}>{username?.[0]?.toUpperCase()}</Text>
              </View>
            )}
            <View style={s.avatarEditBadge}>
              <Ionicons name="camera" size={14} color="#000" />
            </View>
          </TouchableOpacity>
        </View>

        {/* Поля ввода */}
        <View style={s.form}>
          <Text style={s.label}>Имя</Text>
          <TextInput
            style={s.input}
            value={fullName}
            onChangeText={setFullName}
            placeholder="Ваше имя"
            placeholderTextColor="#52525b"
            maxLength={50}
          />

          <Text style={s.label}>Username</Text>
          <TextInput
            style={s.input}
            value={username}
            onChangeText={setUsername}
            placeholder="username"
            placeholderTextColor="#52525b"
            autoCapitalize="none"
            maxLength={20}
          />

          <Text style={s.label}>О себе</Text>
          <TextInput
            style={[s.input, s.textArea]}
            value={bio}
            onChangeText={setBio}
            placeholder="Расскажите о себе"
            placeholderTextColor="#52525b"
            multiline
            maxLength={150}
          />

          {/* 👇 Блок соцсетей 👇 */}
          <Text style={s.sectionTitle}>Социальные сети</Text>
          
          <View style={s.inputWrapper}>
            <FontAwesome5 name="telegram-plane" size={18} color="#a3e635" style={s.inputIcon} />
            <TextInput
              style={s.socialInput}
              placeholder="Ник в Telegram (без @)"
              placeholderTextColor="#52525b"
              value={telegram}
              onChangeText={setTelegram}
              autoCapitalize="none"
            />
          </View>

          <View style={s.inputWrapper}>
            <FontAwesome5 name="vk" size={18} color="#a3e635" style={s.inputIcon} />
            <TextInput
              style={s.socialInput}
              placeholder="ID или ник ВКонтакте"
              placeholderTextColor="#52525b"
              value={vk}
              onChangeText={setVk}
              autoCapitalize="none"
            />
          </View>

          <View style={s.inputWrapper}>
            <Ionicons name="location" size={20} color="#a3e635" style={s.inputIcon} />
            <TextInput
              style={s.socialInput}
              placeholder="Город, Страна (например, Россия, Москва)"
              placeholderTextColor="#52525b"
              value={location}
              onChangeText={setLocation}
            />
          </View>

        </View>
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#18181b' },
  title: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  cancelText: { color: '#a1a1aa', fontSize: 16 },
  saveText: { color: '#a3e635', fontSize: 16, fontWeight: 'bold' },
  
  scroll: { paddingBottom: 40 },
  coverWrap: { width: '100%', height: 160, backgroundColor: '#18181b', position: 'relative' },
  coverImg: { width: '100%', height: '100%', resizeMode: 'cover' },
  coverPlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#18181b' },
  coverText: { color: '#52525b', marginTop: 8, fontSize: 14 },
  editBadge: { position: 'absolute', bottom: 10, right: 10, backgroundColor: 'rgba(0,0,0,0.6)', padding: 8, borderRadius: 20 },

  avatarWrap: { alignItems: 'center', marginTop: -40, marginBottom: 20 },
  avatarContainer: { position: 'relative' },
  avatar: { width: 90, height: 90, borderRadius: 45, borderWidth: 3, borderColor: '#09090b' },
  avatarPlaceholder: { width: 90, height: 90, borderRadius: 45, backgroundColor: '#27272a', justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: '#09090b' },
  avatarLetter: { color: '#fff', fontSize: 32, fontWeight: 'bold' },
  avatarEditBadge: { position: 'absolute', bottom: 0, right: 0, backgroundColor: '#a3e635', padding: 6, borderRadius: 15, borderWidth: 2, borderColor: '#09090b' },

  form: { paddingHorizontal: 20 },
  label: { color: '#a1a1aa', fontSize: 13, marginBottom: 6, marginLeft: 4 },
  input: { backgroundColor: '#18181b', color: '#fff', borderRadius: 12, padding: 16, fontSize: 16, marginBottom: 20, borderWidth: 1, borderColor: '#27272a' },
  textArea: { minHeight: 100, textAlignVertical: 'top' },

  // Стили для соцсетей
  sectionTitle: { color: '#fff', fontSize: 16, fontWeight: 'bold', marginTop: 10, marginBottom: 12, marginLeft: 4 },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#18181b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272a',
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  inputIcon: { marginRight: 10 },
  socialInput: { flex: 1, color: '#fff', fontSize: 15, paddingVertical: 14 },
})