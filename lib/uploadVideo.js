import { Platform } from 'react-native'
import * as FileSystem from 'expo-file-system/legacy'
import { supabase } from './supabase'

const MIME = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
}
const MAX_BYTES = 50 * 1024 * 1024 // 50 МБ — совпадает с лимитом бакета stories

// Видео нельзя читать в base64, как картинки: 50 МБ превратятся в ~70 МБ строки в памяти
// и приложение может вылететь. FileSystem.uploadAsync отправляет файл потоком прямо с диска.
export async function uploadVideo(bucket, uri, userId) {
  const rawExt = uri.split('?')[0].split('.').pop()?.toLowerCase() || 'mp4'
  const ext = MIME[rawExt] ? rawExt : 'mp4'
  const contentType = MIME[ext]
  const path = `${userId}/${Date.now()}.${ext}`

  if (Platform.OS === 'web') {
    const res = await fetch(uri)
    const blob = await res.blob()
    if (blob.size > MAX_BYTES) throw new Error('Видео слишком большое (максимум 50 МБ).')
    const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType, upsert: false })
    if (error) throw error
  } else {
    const info = await FileSystem.getInfoAsync(uri)
    if (!info.exists) throw new Error('Файл не найден')
    if (info.size > MAX_BYTES) throw new Error('Видео слишком большое (максимум 50 МБ).')

    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error('Нет активной сессии')

    const url = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/${bucket}/${path}`
    const res = await FileSystem.uploadAsync(url, uri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
        'Content-Type': contentType,
        'x-upsert': 'false',
      },
    })

    if (res.status < 200 || res.status >= 300) {
      let message = 'Не удалось загрузить видео'
      try { message = JSON.parse(res.body)?.message || message } catch {}
      throw new Error(message)
    }
  }

  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
}

// Удаляет файлы по публичным ссылкам. Ошибки глушим: это уборка, она не должна ломать основной сценарий.
export async function removeFromStorage(bucket, urls) {
  const marker = `/object/public/${bucket}/`
  const paths = (urls || [])
    .filter(Boolean)
    .map((u) => {
      const i = u.indexOf(marker)
      return i === -1 ? null : decodeURIComponent(u.slice(i + marker.length).split('?')[0])
    })
    .filter(Boolean)
  if (!paths.length) return
  try {
    await supabase.storage.from(bucket).remove(paths)
  } catch {}
}