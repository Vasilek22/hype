import { View, Text, Image, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

const NEON = '#a3e635'
const BG = '#09090b'

// Зубчатая печать с галочкой (три повёрнутых квадрата = 12 «зубчиков»)
export function Seal({ size = 30 }) {
  const angles = [0, 30, 60]
  const outer = size * 0.8
  const inner = size * 0.66
  return (
    <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}>
      {angles.map((a) => (
        <View
          key={`o${a}`}
          style={{
            position: 'absolute', width: outer, height: outer, borderRadius: outer * 0.28,
            backgroundColor: BG, transform: [{ rotate: `${a}deg` }],
          }}
        />
      ))}
      {angles.map((a) => (
        <View
          key={`i${a}`}
          style={{
            position: 'absolute', width: inner, height: inner, borderRadius: inner * 0.28,
            backgroundColor: NEON, transform: [{ rotate: `${a}deg` }],
          }}
        />
      ))}
      <Ionicons name="checkmark" size={size * 0.52} color="#000" />
    </View>
  )
}

export default function HypeAvatar({ url, size = 100, streak = null, isVerified = false }) {
  const ringWidth = 2
  const gap = 2
  const imageSize = size - (ringWidth + gap) * 2

  return (
    <View style={{ width: size, height: size }}>
      {/* Неоновое кольцо с тёмным зазором. Свечение висит на самом кольце:
          у прозрачного View тень не рисуется ни на iOS, ни на Android */}
      <View
        style={[
          s.ring,
          { width: size, height: size, borderRadius: size / 2, borderWidth: ringWidth, padding: gap },
        ]}
      >
        {url ? (
          <Image
            source={{ uri: url }}
            style={{ width: imageSize, height: imageSize, borderRadius: imageSize / 2 }}
          />
        ) : (
          <View style={[s.placeholder, { width: imageSize, height: imageSize, borderRadius: imageSize / 2 }]}>
            <Ionicons name="person" size={size * 0.4} color="#71717a" />
          </View>
        )}
      </View>

      {/* Серия дней — слева сверху */}
      {streak > 0 && (
        <View style={s.streakBadge}>
          <Ionicons name="flame" size={16} color={NEON} />
          <Text style={s.streakText}>{streak}</Text>
        </View>
      )}

      {/* Верификация — справа снизу */}
      {isVerified && (
        <View style={s.verifyWrapper}>
          <Seal size={34} />
        </View>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  ring: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: BG,
    borderColor: NEON,
    shadowColor: NEON,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 14,
    elevation: 10,
  },
  placeholder: {
    backgroundColor: '#27272a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  // На Android elevation важнее порядка в дереве, поэтому у бейджей она выше, чем у кольца
  streakBadge: {
    position: 'absolute',
    top: -8,
    left: -8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0d1409',
    borderWidth: 1.5,
    borderColor: NEON,
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 4,
    gap: 4,
    shadowColor: NEON,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
    elevation: 16,
    zIndex: 3,
  },
  streakText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
  },
  verifyWrapper: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    elevation: 16,
    zIndex: 3,
  },
})