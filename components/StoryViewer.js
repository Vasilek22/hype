import { useEffect, useState, useRef } from 'react'
import {
  View, Text, StyleSheet, TouchableOpacity, Platform, Modal, useWindowDimensions,
} from 'react-native'
import { VideoView, useVideoPlayer } from 'expo-video'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, {
  useSharedValue, useAnimatedStyle, withTiming, withSpring, runOnJS,
} from 'react-native-reanimated'

const SWIPE_X = 70          // насколько протянуть, чтобы переключить
const SWIPE_VELOCITY = 600  // или достаточно резкий флик
const CLOSE_Y = 120         // свайп вниз для закрытия
const BACK_ZONE = 0.3       // тап в левых 30% экрана = предыдущая
const AXIS_X = 1
const AXIS_Y = 2

const safe = (fn) => { try { fn() } catch (e) {} }

/**
 * stories        — все истории профиля (по порядку)
 * index          — индекс открытой истории, null = закрыто
 * onIndexChange  — (newIndex) => void
 */
export default function StoryViewer({ stories = [], index = null, isOwn, onIndexChange, onClose, onDelete }) {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()

  const story = index != null ? stories[index] ?? null : null
  const total = stories.length

  const translateX = useSharedValue(0)
  const translateY = useSharedValue(0)
  const progress = useSharedValue(0)
  const heartScale = useSharedValue(1)
  const isClosing = useSharedValue(false)
  const axis = useSharedValue(0)
  const hasPrev = useSharedValue(false)
  const hasNext = useSharedValue(false)

  const [isPaused, setIsPaused] = useState(false)
  const [isLiked, setIsLiked] = useState(false)

  const playerRef = useRef(null)
  const isClosingRef = useRef(false)
  const pausedRef = useRef(false)
  const indexRef = useRef(index)
  const totalRef = useRef(total)
  const armedRef = useRef(false)     // видео уже «своё», а не хвост предыдущего
  const endedRef = useRef(false)
  const startedAtRef = useRef(0)

  indexRef.current = index
  totalRef.current = total

  const player = useVideoPlayer(null, (p) => { p.loop = false })
  playerRef.current = player

  useEffect(() => {
    hasPrev.value = index != null && index > 0
    hasNext.value = index != null && index < total - 1
  }, [index, total])

  // ───────── JS-поток: управление плеером и навигация ─────────
  const handlePause = () => {
    if (isClosingRef.current || !playerRef.current) return
    safe(() => playerRef.current.pause())
    pausedRef.current = true
    setIsPaused(true)
  }

  const handlePlay = () => {
    if (isClosingRef.current || !playerRef.current) return
    safe(() => playerRef.current.play())
    pausedRef.current = false
    setIsPaused(false)
  }

  const handleClose = () => {
    if (isClosingRef.current) return
    isClosingRef.current = true
    isClosing.value = true
    safe(() => playerRef.current?.pause())
    onClose?.()
  }

  const restart = () => {
    progress.value = 0
    endedRef.current = false
    startedAtRef.current = Date.now()
    pausedRef.current = false
    setIsPaused(false)
    safe(() => {
      playerRef.current.currentTime = 0
      playerRef.current.play()
    })
  }

  // dir: +1 следующая, -1 предыдущая
  const go = (dir) => {
    if (isClosingRef.current || indexRef.current == null) return
    const next = indexRef.current + dir
    if (next >= totalRef.current) return handleClose()  // после последней — закрываем
    if (next < 0) return restart()                      // «назад» на первой — с начала
    onIndexChange?.(next)
  }

  // Вызывается после анимации «вылета» — новая история заезжает с той же стороны
  const slideTo = (dir) => {
    translateX.value = dir * width * 0.3
    go(dir)
  }

  const handleTap = (x) => go(x < width * BACK_ZONE ? -1 : 1)

  // ───────── Смена истории ─────────
  useEffect(() => {
    if (!story?.video_url) return
    isClosing.value = false
    isClosingRef.current = false
    endedRef.current = false
    armedRef.current = false
    pausedRef.current = false
    startedAtRef.current = Date.now()
    translateY.value = 0
    progress.value = 0
    translateX.value = withTiming(0, { duration: 180 })
    setIsPaused(false)
    setIsLiked(false)
    safe(() => {
      player.replace(story.video_url)
      player.play()
    })
  }, [story?.id, story?.video_url])

  // Прогресс + автопереход, когда видео доиграло
  useEffect(() => {
    if (!story) return
    const timer = setInterval(() => {
      const p = playerRef.current
      if (!p || isClosingRef.current || pausedRef.current) return
      const d = p.duration
      if (!(d > 0)) return
      const cur = p.currentTime
      // После replace() плеер ещё секунду отдаёт время старого видео.
      // Считаем видео «своим», только когда время реально откатилось к началу.
      if (cur < d - 0.5) armedRef.current = true
      if (!armedRef.current) return

      progress.value = Math.min(1, Math.max(0, cur / d))
      if (!endedRef.current && Date.now() - startedAtRef.current > 700 && cur >= d - 0.3) {
        endedRef.current = true
        go(1)
      }
    }, 100)
    return () => clearInterval(timer)
  }, [story?.id])

  // ───────── Жесты ─────────
  // Удержание = пауза
  const hold = Gesture.LongPress()
    .minDuration(200)
    .onStart(() => {
      if (isClosing.value) return
      runOnJS(handlePause)()
    })
    .onFinalize((_e, success) => {
      if (isClosing.value || !success) return
      runOnJS(handlePlay)()
    })

  // Свайп: по горизонтали — листаем, вниз — закрываем. Ось выбираем один раз за жест.
  const pan = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .activeOffsetY([-12, 12])
    .onStart(() => {
      if (isClosing.value) return
      axis.value = 0
      runOnJS(handlePause)()
    })
    .onUpdate((e) => {
      if (isClosing.value) return
      if (axis.value === 0) {
        axis.value = Math.abs(e.translationX) > Math.abs(e.translationY) ? AXIS_X : AXIS_Y
      }
      if (axis.value === AXIS_X) {
        const dx = e.translationX
        const blocked = (dx < 0 && !hasNext.value) || (dx > 0 && !hasPrev.value)
        translateX.value = blocked ? dx * 0.25 : dx // на краю списка — «резинка»
      } else if (e.translationY > 0) {
        translateY.value = e.translationY
      }
    })
    .onEnd((e) => {
      if (isClosing.value) return
      if (axis.value === AXIS_X) {
        const toNext = (e.translationX < -SWIPE_X || e.velocityX < -SWIPE_VELOCITY) && hasNext.value
        const toPrev = (e.translationX > SWIPE_X || e.velocityX > SWIPE_VELOCITY) && hasPrev.value
        if (toNext || toPrev) {
          const dir = toNext ? 1 : -1
          translateX.value = withTiming(-dir * width, { duration: 150 }, (finished) => {
            if (finished) runOnJS(slideTo)(dir)
          })
        } else {
          translateX.value = withSpring(0, { damping: 18, stiffness: 220 })
          runOnJS(handlePlay)()
        }
      } else if (e.translationY > CLOSE_Y) {
        isClosing.value = true
        translateY.value = withTiming(800, { duration: 200 }, (finished) => {
          if (finished) runOnJS(handleClose)()
        })
      } else {
        translateY.value = withTiming(0, { duration: 200 })
        runOnJS(handlePlay)()
      }
      axis.value = 0
    })

  // Тап по краям: слева — назад, справа — вперёд
  const tap = Gesture.Tap()
    .maxDuration(180)
    .onEnd((e, success) => {
      if (isClosing.value || !success) return
      runOnJS(handleTap)(e.x)
    })

  const composedGesture = Gesture.Simultaneous(pan, hold, tap)

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { translateY: translateY.value }],
    opacity:
      Math.max(0, 1 - translateY.value / 500) *
      (1 - Math.min(0.85, Math.abs(translateX.value) / (width * 1.2))),
  }))

  const progressStyle = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
  }))

  const heartStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }],
  }))

  const handleLike = () => {
    setIsLiked((v) => !v)
    heartScale.value = 1.4
    heartScale.value = withSpring(1, { damping: 10, stiffness: 200 })
  }

  return (
    <Modal
      visible={!!story}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <GestureHandlerRootView style={s.root}>
        <GestureDetector gesture={composedGesture}>
          <Animated.View style={[StyleSheet.absoluteFill, animatedStyle]}>
            <View style={s.videoWrapper}>
              {story && (
                <VideoView
                  player={player}
                  style={s.video}
                  contentFit="cover"
                  nativeControls={false}
                  surfaceType={Platform.OS === 'android' ? 'textureView' : undefined}
                />
              )}
            </View>
            <View style={s.overlay} pointerEvents="none" />
          </Animated.View>
        </GestureDetector>

        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <View style={[s.topBar, { paddingTop: insets.top + 10 }]} pointerEvents="box-none">
            {/* Сегменты: по одному на историю */}
            <View style={s.segments} pointerEvents="none">
              {stories.map((st, i) => (
                <View key={st.id} style={s.segBg}>
                  {i < index ? (
                    <View style={[s.segFill, { width: '100%' }]} />
                  ) : i === index ? (
                    <Animated.View style={[s.segFill, progressStyle]} />
                  ) : null}
                </View>
              ))}
            </View>

            <View style={s.headerRow}>
              <Text style={s.title} numberOfLines={1}>{story?.title}</Text>

              <View style={s.actions}>
                {isOwn && story && (
                  <TouchableOpacity style={s.iconBtn} onPress={() => onDelete?.(story)}>
                    <Ionicons name="trash-outline" size={22} color="#fff" />
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={s.iconBtn} onPress={handleClose}>
                  <Ionicons name="close" size={28} color="#fff" />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {isPaused && (
            <View style={s.pauseIndicator} pointerEvents="none">
              <Ionicons name="pause" size={60} color="rgba(255,255,255,0.7)" />
            </View>
          )}

          <View style={[s.bottomBar, { paddingBottom: insets.bottom + 20 }]} pointerEvents="box-none">
            <Animated.View style={heartStyle}>
              <TouchableOpacity style={s.likeBtn} onPress={handleLike} activeOpacity={0.7}>
                <Ionicons
                  name={isLiked ? 'heart' : 'heart-outline'}
                  size={32}
                  color={isLiked ? '#ef4444' : '#fff'}
                />
              </TouchableOpacity>
            </Animated.View>
          </View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  videoWrapper: { ...StyleSheet.absoluteFillObject, zIndex: 0 },
  video: { width: '100%', height: '100%' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.15)', zIndex: 1 },

  topBar: {
    position: 'absolute', top: 0, left: 0, right: 0,
    paddingHorizontal: 16, zIndex: 2,
  },
  segments: { flexDirection: 'row', gap: 4, marginBottom: 12 },
  segBg: {
    flex: 1, height: 3, backgroundColor: 'rgba(255,255,255,0.3)',
    borderRadius: 2, overflow: 'hidden',
  },
  segFill: { height: '100%', backgroundColor: '#a3e635', borderRadius: 2 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flex: 1, color: '#fff', fontSize: 16, fontWeight: 'bold', textShadowColor: '#000', textShadowRadius: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: { padding: 6, backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 20 },

  pauseIndicator: {
    ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', zIndex: 3,
  },

  bottomBar: {
    position: 'absolute', bottom: 0, right: 0, left: 0,
    paddingHorizontal: 20, alignItems: 'flex-end', zIndex: 2,
  },
  likeBtn: {
    padding: 10, backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 30,
  },
})