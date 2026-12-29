import { StyleSheet, View } from 'react-native'
import { useColors } from '../theme.ts'
import { AppText, Code } from './app-text.tsx'

export interface ScanPanel {
  tone: 'ready' | 'saved' | 'notice' | 'stop'
  title: string
  code?: string
  detail: string
}

/** The answer to the last scan. The screen announces it, so it is not a live region. */
export function ScanResultPanel({ tone, title, code, detail }: ScanPanel) {
  const colors = useColors()
  const color = tone === 'ready' ? 'ink' : 'onPanel'
  const background = {
    ready: colors.surface,
    saved: colors.panelSaved,
    notice: colors.panelNotice,
    stop: colors.panelStop,
  }[tone]
  return (
    <View style={[styles.panel, { backgroundColor: background }]}>
      <AppText variant="heading" color={color}>
        {title}
      </AppText>
      {code && <Code variant="code" color={color} value={code} />}
      <AppText color={color}>{detail}</AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  // The height of a title, a code and one line of detail, so the first result does not move what is below.
  panel: { minHeight: 122, justifyContent: 'center', padding: 16 },
})
