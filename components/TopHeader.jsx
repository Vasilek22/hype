import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNotifications } from '../hooks/useNotifications'
import logoImage from './logo.png'

export default function TopHeader({ title, isMainScreen }) {
  const insets = useSafeAreaInsets()
  const navigation = useNavigation()
  const { unreadCount } = useNotifications()

  const badgeText = unreadCount > 99 ? '99+' : unreadCount

  return (
    <View style={[s.header, { paddingTop: insets.top, height: 60 + insets.top }]}>
      {isMainScreen ? (
        <View style={s.logoContainer}>
          <Image source={logoImage} style={s.logoImage} resizeMode="contain" />
        </View>
      ) : (
        <Text style={s.pageTitle}>{title}</Text>
      )}

      <View style={s.rightIcons}>
        {/* 👇 Кнопка обратной связи с текстом 👇 */}
        {isMainScreen && (
          <TouchableOpacity
            style={s.feedbackBtn}
            onPress={() => navigation.navigate('Feedback')}
            activeOpacity={0.8}
            accessibilityLabel="Обратная связь"
          >
            <Ionicons name="chatbox-ellipses-outline" size={16} color="#a3e635" />
            <Text style={s.feedbackBtnText}>Обратная связь</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={s.iconBtn}
          onPress={() => navigation.navigate('People')}
          accessibilityLabel="Поиск людей"
        >
          <Ionicons name="search-outline" size={24} color="#fff" />
        </TouchableOpacity>

        <TouchableOpacity
          style={s.iconBtn}
          onPress={() => navigation.navigate('Notifications')}
          accessibilityLabel="Уведомления"
        >
          <Ionicons name="notifications-outline" size={24} color="#fff" />
          {unreadCount > 0 && (
            <View style={s.badge}>
              <Text style={s.badgeText}>{badgeText}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  header: {
    backgroundColor: '#09090b',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#18181b',
  },
  logoContainer: { flexDirection: 'row', alignItems: 'center' },
  logoImage: { width: 120, height: 36, marginLeft: -15 },
  pageTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  rightIcons: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  iconBtn: { padding: 4, position: 'relative' },

  // ── Кнопка «Обратная связь» ──
  feedbackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(163, 230, 53, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(163, 230, 53, 0.5)',
    shadowColor: '#a3e635',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
  },
  feedbackBtnText: {
    color: '#a3e635',
    fontWeight: '700',
    fontSize: 12,
    letterSpacing: 0.3,
  },

  badge: {
    position: 'absolute',
    top: -2,
    right: -6,
    backgroundColor: '#a3e635',
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: '#09090b',
  },
  badgeText: { color: '#000', fontSize: 10, fontWeight: '900' },
})