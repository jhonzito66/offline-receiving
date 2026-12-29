import { StyleSheet, View } from 'react-native'
import type { Box } from '../boxes.ts'
import { describeRejection, formatWeight, join, NEXT_STEP, NEXT_STEP_COUNTED, speak, statusWords } from '../text.ts'
import { useColors, useTextScale } from '../theme.ts'
import { AppText, Code } from './app-text.tsx'
import { StatusLabel } from './status-label.tsx'

/** One box, read as one item by screen readers. */
export function BoxRow({ box }: { box: Box }) {
  const colors = useColors()
  const { stacked } = useTextScale()
  const { barcode, listed, status } = box
  const product = listed ? [listed.productName, formatWeight(listed.weightGrams)] : []
  const reason = box.rejection && describeRejection(box.rejection)
  const rejected = status === 'rejected' && reason
  const next = box.rejection?.reason === 'already_received' && box.cell === 'received' ? NEXT_STEP_COUNTED : NEXT_STEP
  const note =
    status === 'received' ? 'Not scanned on this phone' : reason && !rejected && `Earlier scan rejected: ${reason}`
  const label = speak([barcode, product.join(', '), statusWords[status], rejected, rejected && next, note])

  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.rule }]}
    >
      <View style={stacked ? styles.column : styles.row}>
        <View style={!stacked && styles.text}>
          <Code value={barcode} />
          {listed && (
            <AppText variant="small" color="inkMuted">
              {join(product, stacked)}
            </AppText>
          )}
        </View>
        <View style={!stacked && styles.status}>
          <StatusLabel status={status} />
        </View>
      </View>
      {rejected && (
        <View style={styles.block}>
          <AppText>{reason}</AppText>
          <AppText variant="strong">{next}</AppText>
        </View>
      )}
      {note && (
        <AppText variant="small" color="inkMuted">
          {note}
        </AppText>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { minHeight: 64, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  column: { gap: 4 },
  text: { flex: 1 },
  // As high as the first line, the code.
  status: { minHeight: 24, justifyContent: 'center' },
  block: { marginTop: 8 },
})
