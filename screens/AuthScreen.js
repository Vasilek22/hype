import { useState } from 'react'
import {
  View, TextInput, Text, Alert, StyleSheet, TouchableOpacity,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useNavigation } from '@react-navigation/native'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { humanizeError } from '../lib/utils'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/
const NEON = '#a3e635'

export default function AuthScreen() {
  const navigation = useNavigation()
  const { signIn, signUp } = useAuth()
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)

  const isLogin = mode === 'login'

  const openDoc = (docId) => navigation.navigate('Legal', { docId })

  // В username разрешаем только латиницу, цифры и «_». Пробелы и остальное отбрасываем.
  const onUsernameChange = (t) => {
    const clean = t.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20)
    setUsername(clean)
  }

  const submit = async () => {
    if (busy) return

    const mail = email.trim().toLowerCase()
    const name = username.trim().toLowerCase()

    if (!EMAIL_RE.test(mail)) return Alert.alert('Проверьте данные', 'Введите корректный email.')
    if (password.length < 6) return Alert.alert('Проверьте данные', 'Пароль — минимум 6 символов.')

    if (!isLogin) {
      if (/\s/.test(username)) {
        return Alert.alert('Проверьте данные', 'В username нельзя использовать пробелы.')
      }
      if (!USERNAME_RE.test(name)) {
        return Alert.alert(
          'Проверьте данные',
          'Username: 3–20 символов, латиница, цифры и «_».'
        )
      }
      if (!agreed) {
        return Alert.alert(
          'Нужно согласие',
          'Чтобы зарегистрироваться, примите условия пользовательского соглашения и правил.'
        )
      }
    }

    setBusy(true)
    try {
      if (isLogin) {
        await signIn({ email: mail, password })
      } else {
        // Проверяем, не занят ли username (до signUp)
        try {
          const { data: taken, error: checkErr } = await supabase.rpc(
            'is_username_taken',
            { p_username: name }
          )
          if (!checkErr && taken === true) {
            setBusy(false)
            return Alert.alert(
              'Username занят',
              'Этот username уже используется. Придумайте другой.'
            )
          }
        } catch (_) {
          // если RPC ещё не создана — пропускаем проверку, отловим ошибку на signUp
        }

        const data = await signUp({
          email: mail,
          password,
          username: name,
          fullName: fullName.trim(),
        })

        if (data?.user && data.user.identities?.length === 0) {
          throw new Error('User already registered')
        }

        if (!data?.session) {
          Alert.alert(
            'Проверь почту',
            'Мы отправили письмо для подтверждения email. После подтверждения сможешь войти.'
          )
          setMode('login')
          setPassword('')
        }
      }
    } catch (e) {
      const msg = String(e?.message || '')
      if (e?.code === '23505' || /username/i.test(msg) || /duplicate/i.test(msg)) {
        Alert.alert('Username занят', 'Этот username уже используется. Придумайте другой.')
      } else {
        Alert.alert('Ошибка', humanizeError(e))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={s.box}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={s.logoRow}>
          <Text style={s.logoText}>HYPE</Text>
          <View style={s.logoDot} />
        </View>
        <Text style={s.title}>{isLogin ? 'Вход' : 'Регистрация'}</Text>

        {!isLogin && (
          <>
            {/* Поле username с фиксированной «собакой» слева */}
            <View style={s.usernameRow}>
              <Text style={s.atSign}>@</Text>
              <TextInput
                style={s.usernameInput}
                placeholder="username"
                placeholderTextColor="#666"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={20}
                value={username}
                onChangeText={onUsernameChange}
              />
            </View>
            <TextInput
              style={s.input}
              placeholder="Имя"
              placeholderTextColor="#666"
              maxLength={50}
              value={fullName}
              onChangeText={setFullName}
            />
          </>
        )}

        <TextInput
          style={s.input}
          placeholder="Email"
          placeholderTextColor="#666"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          style={s.input}
          placeholder="Пароль"
          placeholderTextColor="#666"
          secureTextEntry
          autoCapitalize="none"
          autoComplete={isLogin ? 'current-password' : 'new-password'}
          textContentType={isLogin ? 'password' : 'newPassword'}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submit}
          returnKeyType="go"
        />

        {/* Галочка согласия (только при регистрации) */}
        {!isLogin && (
          <View style={s.agreeRow}>
            <TouchableOpacity
              style={s.checkbox}
              onPress={() => setAgreed((v) => !v)}
              activeOpacity={0.7}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: agreed }}
            >
              <Ionicons
                name={agreed ? 'checkbox' : 'square-outline'}
                size={22}
                color={agreed ? NEON : '#71717a'}
              />
            </TouchableOpacity>

            <Text style={s.agreeText}>
              Я принимаю{' '}
              <Text style={s.linkInline} onPress={() => openDoc('agreement')}>
                Пользовательское соглашение
              </Text>
              {', '}
              <Text style={s.linkInline} onPress={() => openDoc('privacy')}>
                Политику обработки персональных данных
              </Text>
              {', '}
              <Text style={s.linkInline} onPress={() => openDoc('community')}>
                Правила сообщества
              </Text>
              {' и '}
              <Text style={s.linkInline} onPress={() => openDoc('hype_drop')}>
                Правила Hype Drop
              </Text>
              {'. '}
              <Text style={s.linkMuted} onPress={() => openDoc('pd_consent')}>
                Согласие на распространение данных
              </Text>
            </Text>
          </View>
        )}

        <TouchableOpacity style={[s.btn, busy && { opacity: 0.6 }]} onPress={submit} disabled={busy}>
          {busy ? (
            <ActivityIndicator color="#000" />
          ) : (
            <Text style={s.btnText}>{isLogin ? 'Войти' : 'Зарегистрироваться'}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity onPress={() => setMode(isLogin ? 'register' : 'login')} disabled={busy}>
          <Text style={s.link}>
            {isLogin ? 'Нет аккаунта? Регистрация' : 'Уже есть аккаунт? Войти'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#09090b' },
  box: { flexGrow: 1, padding: 24, justifyContent: 'center' },
  logoRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  logoText: { fontSize: 32, fontWeight: '900', color: '#fff', letterSpacing: 1 },
  logoDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: NEON, marginLeft: 4, marginTop: 14 },
  title: { fontSize: 24, color: '#a1a1aa', marginBottom: 24 },

  input: {
    backgroundColor: '#18181b', borderWidth: 1, borderColor: '#27272a', color: '#fff',
    padding: 14, marginBottom: 12, borderRadius: 12, fontSize: 15,
  },

  // Поле username с префиксом @
  usernameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  atSign: {
    color: NEON,
    fontSize: 16,
    fontWeight: '800',
    marginRight: 2,
  },
  usernameInput: {
    flex: 1,
    color: '#fff',
    fontSize: 15,
    paddingVertical: 14,
  },

  agreeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 4,
    marginBottom: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#111113',
    borderWidth: 1,
    borderColor: '#27272a',
  },
  checkbox: { padding: 2, marginRight: 10 },
  agreeText: { flex: 1, color: '#a1a1aa', fontSize: 13, lineHeight: 19 },
  linkInline: { color: NEON, fontWeight: '600' },
  linkMuted: { color: '#71717a' },

  btn: { backgroundColor: NEON, padding: 14, borderRadius: 12, alignItems: 'center', marginTop: 4 },
  btnText: { color: '#000', fontWeight: 'bold', fontSize: 16 },
  link: { marginTop: 20, color: NEON, textAlign: 'center', fontSize: 14 },
})