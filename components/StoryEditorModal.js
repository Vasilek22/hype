import { useState, useEffect } from 'react'
import { 
  Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, 
  ActivityIndicator, Alert, Platform 
} from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export default function StoryEditorModal({ visible, mode, story, busy, onClose, onSubmit }) {
  const insets = useSafeAreaInsets()
  const [title, setTitle] = useState('')
  const [video, setVideo] = useState(null)

  useEffect(() => {
    if (visible) {
      setTitle(mode === 'edit' ? story?.title ?? '' : '')
      setVideo(null)
    }
  }, [visible, mode, story])

  // 📸 Выбор из галереи
  const pickVideo = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (status !== 'granted') {
        return Alert.alert('Нет доступа', 'Разрешите доступ к галерее в настройках.')
      }
      
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        allowsEditing: true,
        quality: 0.8,
      })
      if (!res.canceled) setVideo(res.assets[0].uri)
    } catch (e) {
      Alert.alert('Ошибка', 'Не удалось открыть галерею.')
    }
  }

  // 🎥 Запись на камеру
  const recordVideo = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync()
      if (status !== 'granted') {
        return Alert.alert('Нет доступа', 'Разрешите доступ к камере в настройках.')
      }
      
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['videos'],
        videoMaxDuration: 60, // Максимум 60 секунд
        quality: 0.8,
      })
      if (!res.canceled) setVideo(res.assets[0].uri)
    } catch (e) {
      Alert.alert('Ошибка', 'Не удалось открыть камеру.')
    }
  }

  const handleSave = () => {
    if (mode === 'add' && !video) return Alert.alert('Ошибка', 'Выберите или запишите видео для истории.')
    if (!title.trim()) return Alert.alert('Ошибка', 'Введите название.')
    onSubmit({ title, videoUri: video })
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={[s.sheet, { paddingBottom: insets.bottom + 20 }]}>
          
          <View style={s.header}>
            <Text style={s.title}>{mode === 'edit' ? 'Изменить историю' : 'Новая история'}</Text>
            <TouchableOpacity onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={24} color="#fff" />
            </TouchableOpacity>
          </View>

          {/* Если видео уже выбрано/записано */}
          {video ? (
            <View style={s.videoSelected}>
              <Ionicons name="checkmark-circle" size={32} color="#a3e635" />
              <Text style={s.videoSelectedText}>Видео готово к загрузке</Text>
              <TouchableOpacity onPress={() => setVideo(null)}>
                <Text style={s.changeVideoText}>Заменить видео</Text>
              </TouchableOpacity>
            </View>
          ) : (
            // Если видео нет — показываем 2 кнопки
            <View style={s.actionRow}>
              <TouchableOpacity style={s.actionBtn} onPress={pickVideo}>
                <View style={s.actionIconWrap}>
                  <Ionicons name="images-outline" size={28} color="#a3e635" />
                </View>
                <Text style={s.actionText}>Галерея</Text>
              </TouchableOpacity>

              {/* Скрываем камеру на Web, так как в браузере нет прямого захвата */}
              {Platform.OS !== 'web' && (
                <TouchableOpacity style={s.actionBtn} onPress={recordVideo}>
                  <View style={s.actionIconWrap}>
                    <Ionicons name="videocam-outline" size={28} color="#a3e635" />
                  </View>
                  <Text style={s.actionText}>Снять видео</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <TextInput
            style={s.input}
            placeholder="Название (например: Путешествия ✈️)"
            placeholderTextColor="#71717a"
            value={title}
            onChangeText={setTitle}
            maxLength={20}
          />

          <TouchableOpacity style={s.saveBtn} onPress={handleSave} disabled={busy}>
            {busy ? <ActivityIndicator color="#000" /> : <Text style={s.saveText}>Сохранить</Text>}
          </TouchableOpacity>

        </View>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  sheet: { 
    backgroundColor: '#09090b', 
    borderTopLeftRadius: 24, 
    borderTopRightRadius: 24, 
    padding: 20,
    borderTopWidth: 1,
    borderColor: '#27272a'
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  title: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  closeBtn: { padding: 4 },
  
  // Кнопки "Галерея" и "Снять видео"
  actionRow: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  actionBtn: {
    flex: 1,
    backgroundColor: '#18181b',
    borderRadius: 16,
    paddingVertical: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#27272a',
  },
  actionIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(163, 230, 53, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  actionText: { color: '#fff', fontSize: 14, fontWeight: '600' },

  // Плашка когда видео готово
  videoSelected: {
    backgroundColor: '#18181b',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(163, 230, 53, 0.4)',
    borderStyle: 'dashed',
  },
  videoSelectedText: {
    color: '#e4e4e7',
    fontSize: 15,
    fontWeight: '600',
    marginTop: 12,
    marginBottom: 8,
  },
  changeVideoText: { color: '#a3e635', fontSize: 14, fontWeight: 'bold' },

  input: { 
    backgroundColor: '#18181b', 
    color: '#fff', 
    borderRadius: 12, 
    padding: 16, 
    fontSize: 16, 
    marginBottom: 20, 
    borderWidth: 1, 
    borderColor: '#27272a' 
  },
  saveBtn: { 
    backgroundColor: '#a3e635', 
    padding: 16, 
    borderRadius: 12, 
    alignItems: 'center' 
  },
  saveText: { color: '#000', fontWeight: 'bold', fontSize: 16 },
})