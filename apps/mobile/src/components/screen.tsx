import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useColors, useTextScale } from '../theme.ts'
import { SyncBar } from './sync-bar.tsx'

/**
 * Sync bar, scrolling content and an optional footer with the main actions: Deliveries, Delivery and Review.
 * With large text or on a short screen the bar and the footer scroll too, because they could cover the whole screen.
 */
export function Screen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const colors = useColors()
  const { scrollAll } = useTextScale()
  const { bottom, left, right } = useSafeAreaInsets()
  const actions = footer && (
    <View
      style={[
        styles.footer,
        { backgroundColor: colors.surface, borderColor: colors.rule, paddingBottom: Math.max(12, bottom) },
      ]}
    >
      {footer}
    </View>
  )
  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas, paddingLeft: left, paddingRight: right }]}>
      {!scrollAll && <SyncBar />}
      <ScrollView contentContainerStyle={{ paddingBottom: footer ? 0 : bottom }}>
        {scrollAll && <SyncBar />}
        {children}
        {scrollAll && actions}
      </ScrollView>
      {!scrollAll && actions}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 8, borderTopWidth: 1 },
})
