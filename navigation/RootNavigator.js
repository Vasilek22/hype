import { View, ActivityIndicator } from 'react-native'
import { NavigationContainer, DarkTheme } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAuth } from '../contexts/AuthContext'
import { useUnreadCount } from '../hooks/useUnreadCount'

import AuthScreen from '../screens/AuthScreen'
import FeedScreen from '../screens/FeedScreen'
import CreatePostScreen from '../screens/CreatePostScreen'
import ProfileScreen from '../screens/ProfileScreen'
import EditProfileScreen from '../screens/EditProfileScreen'
import PeopleScreen from '../screens/PeopleScreen'
import ChatsScreen from '../screens/ChatsScreen'
import ChatRoomScreen from '../screens/ChatRoomScreen'
import CommentsScreen from '../screens/CommentsScreen'
import FollowListScreen from '../screens/FollowListScreen'
import NotificationsScreen from '../screens/NotificationsScreen'
import HypeDropScreen from '../screens/HypeDropScreen'
import AdminScreen from '../screens/AdminScreen'
import FeedbackScreen from '../screens/FeedbackScreen'
import LegalScreen from '../screens/LegalScreen'
import TopHeader from '../components/TopHeader'
import DonateScreen from '../screens/DonateScreen'

const Stack = createNativeStackNavigator()
const Tab = createBottomTabNavigator()
const ProfileStack = createNativeStackNavigator()

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: '#a3e635',
    background: '#09090b',
    card: '#09090b',
    text: '#ffffff',
    border: '#27272a',
  },
}

const TITLES = {
  Profile: 'Профиль',
  People: 'Поиск',
  Chats: 'Сообщения',
  News: 'Лента',
  Drops: 'Hype Drop',
  Admin: 'Админ-панель',
  Feedback: 'Обратная связь',
}

const ICONS = {
  News: ['home', 'home-outline'],
  Drops: ['flame', 'flame-outline'],
  Chats: ['chatbubbles', 'chatbubbles-outline'],
  People: ['search', 'search-outline'],
  Profile: ['person', 'person-outline'],
  Admin: ['shield-checkmark', 'shield-checkmark-outline'],
  Feedback: ['chatbox-ellipses', 'chatbox-ellipses-outline'],
}

function ProfileStackScreen() {
  return (
    <ProfileStack.Navigator screenOptions={{ headerShown: false }}>
      <ProfileStack.Screen name="MyProfile" component={ProfileScreen} />
      <ProfileStack.Screen name="UserProfile" component={ProfileScreen} />
      <ProfileStack.Screen name="FollowList" component={FollowListScreen} />
    </ProfileStack.Navigator>
  )
}

function MainTabs() {
  const insets = useSafeAreaInsets()
  const unreadMessages = useUnreadCount()
  const { profile } = useAuth()
  const isAdmin = !!profile?.is_admin

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: true,
        header: () => <TopHeader isMainScreen={route.name === 'News'} title={TITLES[route.name] || ''} />,
        tabBarStyle: {
          backgroundColor: '#09090b',
          borderTopColor: '#27272a',
          height: 60 + insets.bottom,
          paddingBottom: insets.bottom > 0 ? insets.bottom : 8,
          paddingTop: 8,
        },
        tabBarActiveTintColor: '#a3e635',
        tabBarInactiveTintColor: '#a1a1aa',
        tabBarIcon: ({ focused, color }) => {
          const [on, off] = ICONS[route.name] || ['ellipse', 'ellipse-outline']
          return <Ionicons name={focused ? on : off} size={24} color={color} />
        },
      })}
    >
      <Tab.Screen name="News" component={FeedScreen} options={{ title: 'Лента' }} />
      <Tab.Screen name="Drops" component={HypeDropScreen} options={{ title: 'hype drop' }} />
      <Tab.Screen
        name="Chats"
        component={ChatsScreen}
        options={{
          title: 'Чаты',
          tabBarBadge: unreadMessages > 0 ? (unreadMessages > 99 ? '99+' : unreadMessages) : undefined,
          tabBarBadgeStyle: { backgroundColor: '#a3e635', color: '#000', fontWeight: 'bold' },
        }}
      />

      {isAdmin && (
        <Tab.Screen
          name="Admin"
          component={AdminScreen}
          options={{ title: 'Админ' }}
        />
      )}

      <Tab.Screen name="People" component={PeopleScreen} options={{ title: 'Поиск' }} />
      <Tab.Screen
        name="Profile"
        component={ProfileStackScreen}
        options={{ title: 'Профиль', headerShown: false }}
      />
    </Tab.Navigator>
  )
}

export default function RootNavigator() {
  const { session, loading } = useAuth()

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: '#09090b', justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#a3e635" />
      </View>
    )
  }

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {session ? (
          <>
            <Stack.Screen name="Main" component={MainTabs} />
            <Stack.Screen name="CreatePost" component={CreatePostScreen} options={{ presentation: 'modal' }} />
            <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ presentation: 'modal' }} />
            <Stack.Screen name="ChatRoom" component={ChatRoomScreen} />
            <Stack.Screen name="UserProfile" component={ProfileScreen} />
            <Stack.Screen name="FollowList" component={FollowListScreen} />
            <Stack.Screen name="Comments" component={CommentsScreen} />
            <Stack.Screen name="Donate" component={DonateScreen} />
            <Stack.Screen name="Notifications" component={NotificationsScreen} />
            <Stack.Screen name="Feedback" component={FeedbackScreen} options={{ presentation: 'modal' }} />
          </>
        ) : (
          <Stack.Screen name="Auth" component={AuthScreen} />
        )}

        {/* 👇 LegalScreen доступен ВСЕГДА (и до входа, и после) 👇 */}
        <Stack.Screen name="Legal" component={LegalScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  )
}