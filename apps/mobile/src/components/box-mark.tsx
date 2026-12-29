import { useEffect, useState } from 'react'
import { Animated, Easing, StyleSheet, useAnimatedValue, View, type ViewStyle } from 'react-native'
import type { BoxStatus } from '../boxes.ts'
import { useColors } from '../theme.ts'

type Mark = BoxStatus | 'match'

const FILL: Record<Mark, number> = { not_received: 0, rejected: 0, pending: 0.5, synced: 1, received: 1, match: 1 }

interface Props {
  status: Mark
  /** For a cell of the strip, which sets its own width and height and has no check. */
  style?: ViewStyle
  size?: number
  /** Instead of the color of the status, for a mark on a colored background. It has no check. */
  color?: string
  /** Milliseconds before a change of status is drawn. */
  delay?: number
  /** Animate a change of status. It never animates when it first appears. */
  animated?: boolean
}

/** The state of a box as a shape. Hidden from screen readers, so always put the word next to it. */
export function BoxMark({ status, style, size = 20, color: fixedColor, delay = 0, animated = false }: Props) {
  const colors = useColors()
  const [shown, setShown] = useState(status)
  const fill = useAnimatedValue(FILL[status])

  useEffect(() => {
    if (shown === status) return
    const timer = setTimeout(
      () => {
        setShown(status)
        Animated.timing(fill, {
          toValue: FILL[status],
          // A rejection stops: it does not drain.
          duration: animated && status !== 'rejected' ? 240 : 0,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start()
      },
      animated ? delay : 0,
    )
    return () => clearTimeout(timer)
  }, [shown, status, animated, delay, fill])

  const statusColor = {
    not_received: colors.outline,
    pending: colors.pending,
    rejected: colors.rejected,
    synced: colors.synced,
    received: colors.synced,
    match: colors.synced,
  }[shown]
  const color = fixedColor ?? statusColor

  return (
    <View aria-hidden style={[styles.mark, { width: size, height: size, borderColor: color }, style]}>
      <Animated.View style={[styles.fill, { backgroundColor: color, transform: [{ scaleY: fill }] }]} />
      {shown === 'rejected' && <View style={[styles.bar, { backgroundColor: color }]} />}
      {!style && !fixedColor && FILL[shown] === 1 && <View style={[styles.check, { borderColor: colors.onStatus }]} />}
    </View>
  )
}

const styles = StyleSheet.create({
  mark: { borderWidth: 2, borderRadius: 3, overflow: 'hidden' },
  fill: { ...StyleSheet.absoluteFill, transformOrigin: 'bottom' },
  bar: { position: 'absolute', left: 0, right: 0, top: '33%', height: '34%' },
  check: {
    position: 'absolute',
    left: 3,
    top: 4,
    width: 10,
    height: 6,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: '-45deg' }],
  },
})
