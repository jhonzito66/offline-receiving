import { Text, type TextProps, useWindowDimensions } from 'react-native'
import { type ColorToken, textStyles, useColors } from '../theme.ts'

type Variant = keyof typeof textStyles

/** iOS grows each text style at its own rate, so that headings do not outgrow the screen. */
const ramps: Record<Variant, TextProps['dynamicTypeRamp']> = {
  code: 'largeTitle',
  count: 'title1',
  heading: 'title3',
  body: 'body',
  strong: 'body',
  small: 'subheadline',
  smallStrong: 'subheadline',
}

interface Props extends TextProps {
  variant?: Variant
  color?: ColorToken
}

/** Every text in the app. For a section title, add `accessibilityRole="header"`. */
export function AppText({ variant = 'body', color = 'ink', style, ...props }: Props) {
  const colors = useColors()
  const { fontScale } = useWindowDimensions()
  return (
    <Text
      // A new text for each scale: otherwise one already on screen may keep its old size when the setting changes.
      key={fontScale}
      dynamicTypeRamp={ramps[variant]}
      style={[textStyles[variant], { color: colors[color], fontVariant: ['tabular-nums'] }, style]}
      {...props}
    />
  )
}

/** A barcode with its last three characters in bold, because operators match a label by its ending. */
export function Code({ value, ...props }: Omit<Props, 'children'> & { value: string }) {
  return (
    <AppText accessibilityLabel={value} {...props}>
      {/* A zero-width space: if the code does not fit, the line breaks here and the ending stays whole. */}
      {`${value.slice(0, -3)}\u200b`}
      <Text style={{ fontWeight: '800' }}>{value.slice(-3)}</Text>
    </AppText>
  )
}
