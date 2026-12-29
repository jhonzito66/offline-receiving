import { Pressable, StyleSheet } from 'react-native'
import { useColors } from '../theme.ts'
import { AppText } from './app-text.tsx'

interface Props {
  label: string
  onPress: () => void
  /** One primary button per screen. */
  variant?: 'primary' | 'secondary'
  height?: 48 | 56 | 64 | 72
  /** Larger text, for the main action of a screen. */
  prominent?: boolean
  /** Shown instead of `label` while the action runs. Presses are ignored. */
  busyLabel?: string | false
  /** Always show a sentence above the button that says why. */
  disabled?: boolean
  /** For a secondary button on an `ink` background. */
  onInk?: boolean
}

/** Fills the width of a column. In a row, wrap it in a `View` with the flex it needs. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  height = 56,
  prominent = false,
  busyLabel = false,
  disabled = false,
  onInk = false,
}: Props) {
  const colors = useColors()
  const busy = busyLabel !== false
  const text = disabled ? 'inkMuted' : variant === 'primary' || onInk ? 'onInk' : 'ink'

  function background(pressed: boolean) {
    if (disabled) return colors.canvas
    if (variant === 'primary' || onInk) return pressed ? colors.inkMuted : colors.ink
    return pressed ? colors.canvas : colors.surface
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          minHeight: height,
          backgroundColor: background(pressed),
          borderColor: disabled ? colors.outline : variant === 'primary' ? background(pressed) : colors[text],
        },
      ]}
    >
      <AppText variant={prominent ? 'heading' : 'strong'} color={text} style={styles.label}>
        {busyLabel || label}
      </AppText>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: {
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 2,
    borderRadius: 8,
  },
  label: { textAlign: 'center' },
})
