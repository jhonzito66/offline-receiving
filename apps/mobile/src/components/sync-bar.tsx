import { StyleSheet, View } from 'react-native'
import { countScans } from '../boxes.ts'
import { describeSync, join } from '../text.ts'
import { useColors, useTextScale } from '../theme.ts'
import { useAppData } from '../use-app-data.ts'
import { AppText } from './app-text.tsx'
import { Button } from './button.tsx'

/** `Screen` already shows it. */
export function SyncBar() {
  const colors = useColors()
  const { stacked } = useTextScale()
  const { scans, syncNow, ...state } = useAppData()
  const { look, title, lines } = describeSync({ ...state, ...countScans(scans) })
  const offline = look === 'offline'
  const background = { plain: colors.surface, offline: colors.ink, failed: colors.attentionTint }[look]
  const small = { plain: 'inkMuted', offline: 'onInk', failed: 'ink' } as const

  return (
    <View
      style={[
        styles.bar,
        stacked ? styles.column : styles.row,
        { backgroundColor: background, borderColor: offline ? colors.ink : colors.rule },
      ]}
    >
      <View accessible accessibilityLabel={[title.join(', '), ...lines].join('. ')} style={!stacked && styles.text}>
        <AppText variant="strong" color={offline ? 'onInk' : 'ink'}>
          {join(title, stacked)}
        </AppText>
        {lines.map((line) => (
          <AppText key={line} variant="small" color={small[look]}>
            {line}
          </AppText>
        ))}
      </View>
      <View style={!stacked && styles.button}>
        <Button
          label="Sync now"
          busyLabel={state.syncing && 'Syncing'}
          onPress={() => void syncNow()}
          variant="secondary"
          height={48}
          onInk={offline}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { minHeight: 81, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  column: { gap: 12, paddingVertical: 12 },
  text: { flex: 1 },
  // Wide enough for both labels, so the button does not change size.
  button: { minWidth: 108 },
})
