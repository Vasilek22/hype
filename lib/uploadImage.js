import { Platform } from 'react-native'
import { supabase } from './supabase'
// 👇 Подключаем legacy-версию, чтобы старые методы работали без ошибок
import * as FileSystem from 'expo-file-system/legacy' 
import { decode } from 'base64-arraybuffer'

const MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  gif: 'image/gif',
}
const MAX_BYTES = 8 * 1024 * 1024 // 8 МБ

export async function uploadImage(bucket, uri, userId) {
  const rawExt = uri.split('?')[0].split('.').pop()?.toLowerCase() || 'jpg'
  const ext = MIME[rawExt] ? rawExt : 'jpg'
  const path = `${userId}/${Date.now()}.${ext}`

  let arrayBuffer

  if (Platform.OS === 'web') {
    // Логика для Web (браузера)
    const res = await fetch(uri)
    const blob = await res.blob()
    if (blob.size > MAX_BYTES) throw new Error('Файл слишком большой (максимум 8 МБ).')
    arrayBuffer = await blob.arrayBuffer()
  } else {
    // Логика для iOS / Android (работает через legacy API)
    const fileInfo = await FileSystem.getInfoAsync(uri)
    if (!fileInfo.exists) throw new Error('Файл не найден')
    if (fileInfo.size > MAX_BYTES) throw new Error('Файл слишком большой (максимум 8 МБ).')

    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' })
    arrayBuffer = decode(base64)
  }

  // Загрузка в Supabase Storage
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, arrayBuffer, { contentType: MIME[ext], upsert: false })
  
  if (error) throw error

  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
}