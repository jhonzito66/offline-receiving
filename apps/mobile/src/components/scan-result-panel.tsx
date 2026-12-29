import { StyleSheet, Text, View } from 'react-native'
import { speakScanResult } from '../text.ts'
import { useColors, useTextScale } from '../theme.ts'
import { AppText, Code } from './app-text.tsx'
import { BoxMark } from './box-mark.tsx'

export interface ScanPanel {
  tone: 'ready' | 'saved' | 'notice' | 'stop'
  title: string
  code?: string
  detail?: string
  /** What the operator must do, in bold after the detail. */
  next?: string
  /** The state as a shape, so that the tones differ without color. */
  mark?: 'pending' | 'synced' | 'rejected'
}

/** The answer to the last scan. The screen announces it with `speakScanResult`, so it is not a live region. */
export function ScanResultPanel(panel: ScanPanel) {
  const { tone, title, code, detail, next, mark } = panel
  const colors = useColors()
  const { stacked } = useTextScale()
  const color = tone === 'ready' ? 'ink' : 'onPanel'
  const background = {
    ready: colors.surface,
    saved: colors.panelSaved,
    notice: colors.panelNotice,
    stop: colors.panelStop,
  }[tone]
  // Below the mark when the text is large, to have the full width.
  const codeText = code && <Code variant="code" color={color} value={code} />
  return (
    <View
      accessible
      accessibilityLabel={speakScanResult(panel)}
      style={[styles.panel, { backgroundColor: background }]}
    >
      <View style={styles.row}>
        {mark && <BoxMark status={mark} size={44} color={colors.onPanel} />}
        <View style={styles.text}>
          <AppText variant="heading" color={color}>
            {title}
          </AppText>
          {!stacked && codeText}
        </View>
      </View>
      {stacked && codeText}
      <AppText color={color}>
        {detail}
        {detail && next && ' '}
        {next && <Text style={{ fontWeight: '700' }}>{next}</Text>}
      </AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  // The height of a title, a code and one line of detail, so the first result does not move what is below.
  panel: { minHeight: 124, justifyContent: 'center', padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1 },
})
