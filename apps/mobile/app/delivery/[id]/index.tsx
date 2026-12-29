import { useLocalSearchParams, useRouter } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { countBoxes, getBoxes } from '../../../src/boxes.ts'
import { AppText } from '../../../src/components/app-text.tsx'
import { BoxRow } from '../../../src/components/box-row.tsx'
import { BoxStrip, BoxSummary } from '../../../src/components/box-strip.tsx'
import { Button } from '../../../src/components/button.tsx'
import { DeliveryMissing } from '../../../src/components/delivery-missing.tsx'
import { Screen } from '../../../src/components/screen.tsx'
import { SectionTitle } from '../../../src/components/section-title.tsx'
import { formatDateTime, speak, summarize } from '../../../src/text.ts'
import { useColors, useTextScale } from '../../../src/theme.ts'
import { useAppData } from '../../../src/use-app-data.ts'

export default function DeliveryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { deliveries, scans } = useAppData()
  const colors = useColors()
  const { stacked, scrollAll } = useTextScale()
  const router = useRouter()

  const delivery = deliveries.find((item) => item.id === id)
  if (!delivery) {
    return (
      <Screen>
        <DeliveryMissing />
      </Screen>
    )
  }

  const boxes = getBoxes(delivery, scans)
  const counts = countBoxes(boxes)
  const rejected = boxes.filter((box) => box.status === 'rejected')
  const others = boxes.filter((box) => box.status !== 'rejected')
  const [received, ...rest] = summarize(counts)
  if (counts.notReceived) rest.push(`${counts.notReceived} not received`)
  const { closedAt } = delivery
  const headline = closedAt ? `Closed on ${formatDateTime(closedAt)}` : received
  if (closedAt) rest.unshift(received)
  const outcome = delivery.closedWithDifferences && 'Closed with differences'
  const complete = counts.received === counts.total

  const review = (label: string, variant: 'primary' | 'secondary') => (
    <Button
      label={label}
      variant={variant}
      height={72}
      onPress={() => router.navigate({ pathname: '/delivery/[id]/review', params: { id } })}
    />
  )

  const actions =
    delivery.status === 'closed' ? (
      review('See review', 'secondary')
    ) : (
      <View style={stacked ? styles.column : styles.row}>
        <View style={!stacked && styles.narrow}>
          {review('Review and close', complete ? 'primary' : 'secondary')}
        </View>
        <View style={!stacked && styles.wide}>
          <Button
            label="Scan boxes"
            variant={complete ? 'secondary' : 'primary'}
            prominent
            height={72}
            onPress={() => router.navigate({ pathname: '/delivery/[id]/scan', params: { id } })}
          />
        </View>
      </View>
    )

  return (
    <Screen footer={!scrollAll && actions}>
      <View
        accessible
        accessibilityLabel={speak([delivery.supplier, headline, outcome, rest.join(', ')])}
        style={[styles.label, { backgroundColor: colors.surface, borderColor: colors.ink }]}
      >
        <AppText variant="heading">{delivery.supplier}</AppText>
        <AppText variant="count">{headline}</AppText>
        {outcome && <AppText variant="strong">{outcome}</AppText>}
        <BoxStrip boxes={boxes} height={32} />
        <BoxSummary
          boxes={boxes}
          show={closedAt ? ['received', 'pending', 'rejected', 'not_received'] : ['pending', 'rejected', 'not_received']}
        />
      </View>

      {/* Before the boxes, or they would be below the whole list. */}
      {scrollAll && <View style={styles.actions}>{actions}</View>}

      {rejected.length > 0 && <SectionTitle>Needs attention</SectionTitle>}
      {rejected.map((box) => (
        <BoxRow key={box.barcode} box={box} />
      ))}

      {delivery.boxes.length === 0 && <AppText style={styles.empty}>This packing list has no boxes.</AppText>}
      {others.length > 0 && <SectionTitle>Boxes</SectionTitle>}
      {others.map((box) => (
        <BoxRow key={box.barcode} box={box} />
      ))}
    </Screen>
  )
}

const styles = StyleSheet.create({
  label: { margin: 16, marginBottom: 0, padding: 16, gap: 8, borderWidth: 2, borderRadius: 4 },
  actions: { paddingHorizontal: 16, paddingTop: 16 },
  empty: { paddingHorizontal: 16, paddingTop: 24 },
  row: { flexDirection: 'row', gap: 8 },
  column: { gap: 8 },
  narrow: { flex: 2 },
  wide: { flex: 3 },
})
