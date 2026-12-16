import { useState, useCallback } from 'react'
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity, Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LinearGradient } from 'expo-linear-gradient'
import * as Clipboard from 'expo-clipboard'

const NEON = '#a3e635'

// ✏️ Замени значения на свои реквизиты
const REQUISITES = [
  {
    id: 'card',
    icon: 'card-outline',
    label: 'Банковская карта',
    sub: 'МИР',
    value: '2200 7019 3819 5937',
  }
]

export default function DonateScreen({ navigation }) {
  const insets = useSafeAreaInsets()
  const [copiedId, setCopiedId] = useState(null)

  const copy = useCallback(async (item) => {
    try {
      await Clipboard.setStringAsync(item.value)
      setCopiedId(item.id)
      setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev))
      }, 1600)
    } catch {
      Alert.alert('Не удалось скопировать', 'Скопируйте вручную.')
    }
  }, [])

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      {/* Шапка */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Поддержать проект</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Герой-карточка */}
        <LinearGradient
          colors={['rgba(163,230,53,0.22)', 'rgba(163,230,53,0.04)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.hero}
        >
          <View style={s.heroIcon}>
            <Ionicons name="heart" size={34} color={NEON} />
          </View>
          <Text style={s.heroTitle}>Спасибо, что с нами 💚</Text>
          <Text style={s.heroText}>
            HYPE развивается благодаря вам. Любая поддержка помогает
            оплачивать серверы, улучшать приложение и делать новые фичи.
          </Text>
        </LinearGradient>

        <Text style={s.sectionLabel}>РЕКВИЗИТЫ</Text>

        {REQUISITES.map((item) => {
          const copied = copiedId === item.id
          return (
            <View key={item.id} style={s.card}>
              <View style={s.cardTop}>
                <View style={s.iconCircle}>
                  <Ionicons name={item.icon} size={22} color={NEON} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardLabel}>{item.label}</Text>
                  <Text style={s.cardSub}>{item.sub}</Text>
                </View>
              </View>

              <View style={s.valueRow}>
                <Text style={s.valueText} selectable>
                  {item.value}
                </Text>
                <TouchableOpacity
                  style={[s.copyBtn, copied && s.copyBtnDone]}
                  onPress={() => copy(item)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={copied ? 'checkmark' : 'copy-outline'}
                    size={16}
                    color={copied ? '#000' : NEON}
                  />
                  <Text style={[s.copyText, copied && { color: '#000' }]}>
                    {copied ? 'Скопировано' : 'Копировать'}
                  </Text>
                </TouchableOpacity>
              </View>

              {!!item.hint && <Text style={s.hint}>{item.hint}</Text>}
            </View>
          )
        })}

        {/* Примечание */}
        <View style={s.noteCard}>
          <Ionicons name="information-circle-outline" size={20} color="#a1a1aa" />
          <Text style={s.noteText}>
            Переводы добровольные и не являются оплатой услуг. Если хотите
            поддержать иначе — напишите нам в разделе «Обратная связь».
          </Text>
        </View>

        <Text style={s.thanks}>Спасибо за поддержку ❤️</Text>
        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#18181b',
  },
  backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },

  content: { padding: 16 },

  hero: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.35)',
    padding: 20,
    alignItems: 'center',
    marginBottom: 18,
  },
  heroIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(163,230,53,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  heroTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '900',
    marginBottom: 8,
    textAlign: 'center',
  },
  heroText: {
    color: '#d4d4d8',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },

  sectionLabel: {
    color: NEON,
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 10,
    marginLeft: 4,
  },

  card: {
    backgroundColor: '#111113',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#27272a',
    padding: 16,
    marginBottom: 12,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(163,230,53,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardLabel: { color: '#fff', fontSize: 15, fontWeight: '800' },
  cardSub: { color: '#a1a1aa', fontSize: 12, marginTop: 2 },

  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#18181b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272a',
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 8,
  },
  valueText: {
    flex: 1,
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(163,230,53,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.4)',
  },
  copyBtnDone: {
    backgroundColor: NEON,
    borderColor: NEON,
  },
  copyText: {
    color: NEON,
    fontSize: 12.5,
    fontWeight: '700',
  },
  hint: {
    color: '#71717a',
    fontSize: 12,
    marginTop: 10,
    marginLeft: 2,
  },

  noteCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#111113',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#27272a',
    padding: 14,
    marginTop: 6,
  },
  noteText: {
    flex: 1,
    color: '#a1a1aa',
    fontSize: 13,
    lineHeight: 19,
  },

  thanks: {
    color: '#71717a',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 22,
  },
})