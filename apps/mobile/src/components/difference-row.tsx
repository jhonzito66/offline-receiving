import type { ProductComparison } from '@offline-receiving/shared'
import { StyleSheet, View } from 'react-native'
import { describeDifference, formatWeight, speak } from '../text.ts'
import { useColors, useTextScale } from '../theme.ts'
import { AppText } from './app-text.tsx'
import { StatusLabel } from './status-label.tsx'

/** One product of the comparison, read as one item by screen readers. */
export function DifferenceRow({ item }: { item: ProductComparison }) {
  const colors = useColors()
  const { stacked } = useTextScale()
  const { productName, result } = item
  const invoice = result === 'missing_on_invoice' ? 'Not listed' : formatWeight(item.invoiceGrams)
  const packingList = result === 'missing_on_packing_list' ? 'Not listed' : formatWeight(item.packingListGrams)
  const finding = describeDifference(item)
  const line = stacked ? styles.column : styles.row
  const box = [styles.box, { backgroundColor: colors.surface, borderColor: colors.rule }]

  if (result === 'match') {
    return (
      <View accessible accessibilityLabel={speak([productName, invoice, finding])} style={box}>
        <View style={line}>
          <AppText variant="strong" style={!stacked && styles.name}>
            {productName}
          </AppText>
          <AppText>{invoice}</AppText>
          <StatusLabel status="match" />
        </View>
      </View>
    )
  }
  return (
    <View
      accessible
      accessibilityLabel={speak([productName, finding, `Invoice ${invoice}`, `Packing list ${packingList}`])}
      style={box}
    >
      <AppText variant="strong">{productName}</AppText>
      <View style={[styles.finding, { backgroundColor: colors.attentionTint }]}>
        <AppText color="attention" style={{ fontWeight: '600' }}>
          {finding}
        </AppText>
      </View>
      <View style={stacked && styles.pairs}>
        {[
          ['Invoice', invoice],
          ['Packing list', packingList],
        ].map(([name, weight]) => (
          <View key={name} style={line}>
            <AppText color="inkMuted" style={!stacked && styles.name}>
              {name}
            </AppText>
            <AppText>{weight}</AppText>
          </View>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  box: { minHeight: 64, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  column: { alignItems: 'flex-start' },
  pairs: { gap: 8 },
  name: { flex: 1 },
  finding: { marginVertical: 8, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4 },
})
