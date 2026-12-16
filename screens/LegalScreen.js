import { useState, useMemo } from 'react'
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, FlatList,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LEGAL_DOCS, LEGAL_DOC_BY_ID } from '../lib/legalDocs'

const NEON = '#a3e635'

function parseDoc(raw) {
  if (!raw) return []
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean)
  const sections = []
  let cur = { number: null, title: null, blocks: [] }

  const flush = () => {
    if (cur.title || cur.blocks.length > 0) sections.push(cur)
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    // 1) Главный заголовок раздела: "1. ТЕРМИНЫ", "14. ПРЕТЕНЗИИ И СПОРЫ"
    const mainMatch = line.match(/^(\d+)\.\s+([А-ЯЁ0-9\s,\-«»()]+)$/)
    if (mainMatch) {
      flush()
      cur = { number: mainMatch[1], title: mainMatch[2].trim(), blocks: [] }
      continue
    }

    // 2) Заголовок капсом без номера: "ЗАПРЕЩЕНО", "МЕРЫ", "ПОРЯДОК"
    const isHeaderCaps =
      line === line.toUpperCase() &&
      line.length < 65 &&
      !/[.,;:]$/.test(line) &&
      !line.startsWith('-') &&
      !/^\[\s*\]/.test(line) &&
      !/^\d+\.\s+[а-яё]/.test(line)

    if (isHeaderCaps && i > 0) {
      flush()
      cur = { number: null, title: line, blocks: [] }
      continue
    }

    // 3) Чекбокс "[ ] ..."
    if (/^\[\s*\]\s+/.test(line)) {
      cur.blocks.push({ type: 'checkbox', text: line.replace(/^\[\s*\]\s+/, '') })
      continue
    }

    // 4) Буллет "- ..."
    if (line.startsWith('- ')) {
      cur.blocks.push({ type: 'bullet', text: line.slice(2).trim() })
      continue
    }

    // 5) Нумерованный список: "1. Организатор публикует..." (строчная буква)
    const numMatch = line.match(/^(\d+)\.\s+(.+)$/)
    if (numMatch && /^[а-яё]/.test(numMatch[2])) {
      cur.blocks.push({ type: 'numbered', num: numMatch[1], text: numMatch[2].trim() })
      continue
    }

    // 6) Подпункт "2.1. Текст..." / "10.2. Текст..."
    const subMatch = line.match(/^(\d+\.\d+\.?)\s+(.+)$/)
    if (subMatch) {
      cur.blocks.push({ type: 'sub', num: subMatch[1], text: subMatch[2].trim() })
      continue
    }

    // 7) Термин: "Hype (Сервис) — социальная сеть..."
    if (line.includes(' — ')) {
      const [term, ...rest] = line.split(' — ')
      cur.blocks.push({ type: 'term', term: term.trim(), text: rest.join(' — ').trim() })
      continue
    }

    // 8) Обычный абзац
    cur.blocks.push({ type: 'paragraph', text: line })
  }

  flush()
  return sections
}

// Рендер одного блока внутри секции/интро
function renderBlock(b, i) {
  if (b.type === 'bullet') {
    return (
      <View key={i} style={s.bulletRow}>
        <View style={s.bulletDot} />
        <Text style={s.bulletText}>{b.text}</Text>
      </View>
    )
  }
  if (b.type === 'numbered') {
    return (
      <View key={i} style={s.numberedRow}>
        <View style={s.numberedBadge}>
          <Text style={s.numberedBadgeText}>{b.num}</Text>
        </View>
        <Text style={s.numberedText}>{b.text}</Text>
      </View>
    )
  }
  if (b.type === 'checkbox') {
    return (
      <View key={i} style={s.checkboxRow}>
        <Ionicons name="square-outline" size={20} color={NEON} />
        <Text style={s.checkboxText}>{b.text}</Text>
      </View>
    )
  }
  if (b.type === 'sub') {
    return (
      <View key={i} style={s.subRow}>
        <Text style={s.subNum}>{b.num}</Text>
        <Text style={s.subText}>{b.text}</Text>
      </View>
    )
  }
  if (b.type === 'term') {
    return (
      <Text key={i} style={s.termText}>
        <Text style={s.termWord}>{b.term}</Text>
        {' — '}
        <Text style={s.termDesc}>{b.text}</Text>
      </Text>
    )
  }
  return <Text key={i} style={s.paragraph}>{b.text}</Text>
}

export default function LegalScreen({ route, navigation }) {
  const insets = useSafeAreaInsets()
  const initialId = route.params?.docId
  const [activeId, setActiveId] = useState(
    initialId && LEGAL_DOC_BY_ID[initialId] ? initialId : LEGAL_DOCS[0].id
  )

  const doc = LEGAL_DOC_BY_ID[activeId]
  const sections = useMemo(() => parseDoc(doc?.text || ''), [doc])

  const hasIntro = sections.length > 0 && !sections[0].title
  const intro = hasIntro ? sections[0] : null
  const mainSections = hasIntro ? sections.slice(1) : sections

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      {/* Шапка */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle} numberOfLines={1}>Документы</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Табы документов */}
      <View style={s.tabsWrap}>
        <FlatList
          data={LEGAL_DOCS}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyExtractor={(d) => d.id}
          contentContainerStyle={s.tabsRow}
          style={{ flexGrow: 0 }}
          renderItem={({ item }) => {
            const active = item.id === activeId
            return (
              <TouchableOpacity
                style={[s.tab, active && s.tabActive]}
                onPress={() => setActiveId(item.id)}
                activeOpacity={0.8}
              >
                <Text
                  style={[s.tabText, active && { color: '#000' }]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
              </TouchableOpacity>
            )
          }}
        />
      </View>

      {/* Тело документа */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={s.body}
        showsVerticalScrollIndicator={false}
      >
        {intro && (
          <View style={s.introCard}>
            {intro.blocks.map((b, i) => {
              const isMainTitle =
                b.type === 'paragraph' &&
                b.text === b.text.toUpperCase() &&
                b.text.length > 10 &&
                i === 0

              if (isMainTitle) {
                return <Text key={i} style={s.docMainTitle}>{b.text}</Text>
              }
              return renderBlock(b, i)
            })}
          </View>
        )}

        {mainSections.map((sec, si) => (
          <View key={si} style={s.sectionCard}>
            <View style={s.sectionHeader}>
              {sec.number ? (
                <View style={s.numBadge}>
                  <Text style={s.numBadgeText}>{sec.number}</Text>
                </View>
              ) : (
                <View style={s.accentBar} />
              )}
              <Text style={s.sectionTitle}>{sec.title}</Text>
            </View>

            <View style={s.divider} />

            <View style={s.blocks}>
              {sec.blocks.map((b, bi) => renderBlock(b, bi))}
            </View>
          </View>
        ))}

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
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#18181b',
  },
  backBtn: { padding: 8, marginLeft: -8 },
  headerTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 24,
  },

  tabsWrap: {
    borderBottomWidth: 1,
    borderBottomColor: '#18181b',
  },
  tabsRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    alignItems: 'center',
  },
  tab: {
    paddingHorizontal: 14,
    height: 38,
    borderRadius: 14,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    justifyContent: 'center',
  },
  tabActive: { backgroundColor: NEON, borderColor: NEON },
  tabText: {
    color: '#a1a1aa',
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },

  body: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },

  // Вступительная карточка
  introCard: {
    backgroundColor: '#111113',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#27272a',
    padding: 18,
    marginBottom: 16,
    gap: 10,
  },
  docMainTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '900',
    lineHeight: 24,
    marginBottom: 4,
    letterSpacing: 0.3,
  },

  // Карточка раздела
  sectionCard: {
    backgroundColor: '#111113',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#27272a',
    padding: 18,
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  numBadge: {
    minWidth: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: 'rgba(163,230,53,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(163,230,53,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
    marginTop: 1,
  },
  numBadgeText: {
    color: NEON,
    fontSize: 13,
    fontWeight: '900',
    lineHeight: 17,
  },
  accentBar: {
    width: 4,
    height: 22,
    borderRadius: 2,
    backgroundColor: NEON,
    marginTop: 3,
  },
  sectionTitle: {
    flex: 1,
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.3,
    lineHeight: 24,
    paddingTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#1f1f23',
    marginTop: 12,
    marginBottom: 14,
  },

  blocks: { gap: 10 },

  paragraph: {
    color: '#d4d4d8',
    fontSize: 15,
    lineHeight: 24,
  },

  subRow: { flexDirection: 'row', alignItems: 'flex-start' },
  subNum: {
    color: NEON,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 20,
    marginRight: 8,
    minWidth: 34,
    marginTop: 2,
  },
  subText: {
    flex: 1,
    color: '#d4d4d8',
    fontSize: 15,
    lineHeight: 24,
  },

  termText: { fontSize: 15, lineHeight: 24 },
  termWord: { color: '#fff', fontWeight: '800' },
  termDesc: { color: '#a1a1aa' },

  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 2,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: NEON,
    marginTop: 9,
    marginRight: 10,
  },
  bulletText: {
    flex: 1,
    color: '#d4d4d8',
    fontSize: 15,
    lineHeight: 24,
  },

  numberedRow: { flexDirection: 'row', alignItems: 'flex-start' },
  numberedBadge: {
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    marginTop: 1,
  },
  numberedBadgeText: {
    color: NEON,
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 16,
  },
  numberedText: {
    flex: 1,
    color: '#d4d4d8',
    fontSize: 15,
    lineHeight: 24,
  },

  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#18181b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#27272a',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 10,
  },
  checkboxText: {
    flex: 1,
    color: '#e4e4e7',
    fontSize: 15,
    lineHeight: 22,
  },
})