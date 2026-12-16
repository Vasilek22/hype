import { useEffect } from 'react'
import {
  Modal, View, StyleSheet, Pressable, useWindowDimensions, ActivityIndicator,
} from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  useSharedValue, useAnimatedStyle, withTiming, runOnJS,
} from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

const MIN_SCALE = 1
const MAX_SCALE = 4
const DOUBLE_TAP_SCALE = 2.5
const SWIPE_CLOSE_DISTANCE = 120

export default function ImageViewer({ visible, uri, onClose }) {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()

  const scale = useSharedValue(1)
  const savedScale = useSharedValue(1)
  const tx = useSharedValue(0)
  const ty = useSharedValue(0)
  const savedTx = useSharedValue(0)
  const savedTy = useSharedValue(0)

  // Сброс при открытии нового изображения
  useEffect(() => {
    if (!visible) return
    scale.value = 1
    savedScale.value = 1
    tx.value = 0
    ty.value = 0
    savedTx.value = 0
    savedTy.value = 0
  }, [visible, uri])

  const close = () => onClose?.()

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      const next = savedScale.value * e.scale
      scale.value = Math.min(Math.max(next, MIN_SCALE * 0.9), MAX_SCALE)
    })
    .onEnd(() => {
      if (scale.value < MIN_SCALE) {
        scale.value = withTiming(MIN_SCALE)
        savedScale.value = MIN_SCALE
        tx.value = withTiming(0)
        ty.value = withTiming(0)
        savedTx.value = 0
        savedTy.value = 0
      } else if (scale.value > MAX_SCALE) {
        scale.value = withTiming(MAX_SCALE)
        savedScale.value = MAX_SCALE
      } else {
        savedScale.value = scale.value
      }
    })

  const pan = Gesture.Pan()
    .averageTouches(true)
    .onUpdate((e) => {
      // Когда не увеличено — тянем вниз, чтобы закрыть
      if (scale.value <= 1.02) {
        ty.value = e.translationY
        return
      }
      const maxX = (width * (scale.value - 1)) / 2
      const maxY = (height * (scale.value - 1)) / 2
      const nextX = savedTx.value + e.translationX
      const nextY = savedTy.value + e.translationY
      tx.value = Math.min(Math.max(nextX, -maxX), maxX)
      ty.value = Math.min(Math.max(nextY, -maxY), maxY)
    })
    .onEnd((e) => {
      if (scale.value <= 1.02) {
        if (Math.abs(e.translationY) > SWIPE_CLOSE_DISTANCE) {
          runOnJS(close)()
        } else {
          ty.value = withTiming(0)
        }
        return
      }
      savedTx.value = tx.value
      savedTy.value = ty.value
    })

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDelay(250)
    .onEnd((e) => {
      if (scale.value > 1.02) {
        scale.value = withTiming(1)
        savedScale.value = 1
        tx.value = withTiming(0)
        ty.value = withTiming(0)
        savedTx.value = 0
        savedTy.value = 0
      } else {
        scale.value = withTiming(DOUBLE_TAP_SCALE)
        savedScale.value = DOUBLE_TAP_SCALE
        // Приближаем к точке двойного тапа
        const offsetX = width / 2 - e.x
        const offsetY = height / 2 - e.y
        tx.value = withTiming(offsetX * (DOUBLE_TAP_SCALE - 1))
        ty.value = withTiming(offsetY * (DOUBLE_TAP_SCALE - 1))
        savedTx.value = offsetX * (DOUBLE_TAP_SCALE - 1)
        savedTy.value = offsetY * (DOUBLE_TAP_SCALE - 1)
      }
    })

  const singleTap = Gesture.Tap()
    .numberOfTaps(1)
    .maxDelay(250)
    .onEnd(() => {
      // Закрываем по тапу только если не приближено
      if (scale.value <= 1.02) runOnJS(close)()
    })

  const composed = Gesture.Simultaneous(
    pinch,
    pan,
    Gesture.Exclusive(doubleTap, singleTap)
  )

  const imageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value },
    ],
  }))

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <GestureDetector gesture={composed}>
          <Animated.View style={styles.gestureArea}>
            {!!uri && (
              <Animated.Image
                source={{ uri }}
                style={[styles.image, imageStyle]}
                resizeMode="contain"
              />
            )}
          </Animated.View>
        </GestureDetector>

        <Pressable
          onPress={onClose}
          hitSlop={12}
          style={[styles.closeBtn, { top: insets.top + 12 }]}
          accessibilityLabel="Закрыть"
        >
          <Ionicons name="close" size={26} color="#fff" />
        </Pressable>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.96)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  gestureArea: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  closeBtn: {
    position: 'absolute',
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(24,24,27,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
})