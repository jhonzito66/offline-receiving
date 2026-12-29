import { StyleSheet, View } from 'react-native'
import { speakScanResult } from '../text.ts'
import { useColors } from '../theme.ts'
import { AppText, Code } from './app-text.tsx'
import { BoxMark } from './box-mark.tsx'

export interface ScanPanel {
  tone: 'ready' | 'saved' | 'notice' | 'stop'
  title: string
  code?: string
  detail: string
}

/** The answer to the last scan. The screen announces it with `speakScanResult`, so it is not a live region. */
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
    <View
      accessible
      accessibilityLabel={speakScanResult({ title, code, detail })}
      style={[styles.panel, { backgroundColor: background }]}
    >
      <View style={styles.title}>
        {(tone === 'saved' || tone === 'stop') && (
          <BoxMark status={tone === 'saved' ? 'pending' : 'rejected'} size={28} color={colors.onPanel} />
        )}
        <AppText variant="heading" color={color} style={styles.text}>
          {title}
        </AppText>
      </View>
      {code && <Code variant="code" color={color} value={code} />}
      <AppText color={color}>{detail}</AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  // The height of a title, a code and one line of detail, so the first result does not move what is below.
  panel: { minHeight: 124, justifyContent: 'center', padding: 16 },
  title: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1 },
})
