import { StyleSheet, View } from 'react-native'
import { useColors } from '../theme.ts'
import { AppText } from './app-text.tsx'
import { Button } from './button.tsx'

interface Props {
  title: string
  /** One or two sentences. */
  text: string
  action?: { label: string; onPress: () => void }
}

/** Empty, error and confirmation blocks. */
export function Message({ title, text, action }: Props) {
  const colors = useColors()
  return (
    <View style={[styles.message, { backgroundColor: colors.surface, borderColor: colors.rule }]}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      <AppText>{text}</AppText>
      {action && (
        <View style={styles.action}>
          <Button {...action} />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  message: { paddingHorizontal: 16, paddingVertical: 24, gap: 8, borderBottomWidth: 1 },
  action: { marginTop: 8 },
})
