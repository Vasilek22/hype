import 'react-native-url-polyfill/auto'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient } from '@supabase/supabase-js'
import { AppState } from 'react-native'

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Не заданы EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY в .env')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false, // в RN нет URL
  },
  realtime: {
    params: { eventsPerSecond: 10 },
  },
})

// В RN таймеры не работают в фоне — рулим обновлением токена по AppState.
// При Fast Refresh модуль выполняется повторно, поэтому старый слушатель снимаем,
// иначе их будет накапливаться по одному на каждое сохранение файла.
globalThis.__hypeAppStateSub?.remove?.()
globalThis.__hypeAppStateSub = AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh()
  else supabase.auth.stopAutoRefresh()
})

if (AppState.currentState === 'active') supabase.auth.startAutoRefresh()