import { StyleSheet } from 'react-native'
import { AppText } from './app-text.tsx'

/** Above a group of rows. */
export function SectionTitle({ children }: { children: string }) {
  return (
    <AppText variant="heading" accessibilityRole="header" style={styles.title}>
      {children}
    </AppText>
  )
}

const styles = StyleSheet.create({
  title: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8 },
})
