import type { Delivery } from '@offline-receiving/shared'
import { useRouter } from 'expo-router'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { countBoxes, getBoxes, sortDeliveries } from '../src/boxes.ts'
import { AppText } from '../src/components/app-text.tsx'
import { BoxProgress } from '../src/components/box-strip.tsx'
import { Message } from '../src/components/message.tsx'
import { Screen } from '../src/components/screen.tsx'
import { formatDay, join, problemText, speak, summarize } from '../src/text.ts'
import { useColors, useTextScale } from '../src/theme.ts'
import { useAppData } from '../src/use-app-data.ts'

export default function DeliveriesScreen() {
  const { deliveries } = useAppData()
  const sorted = sortDeliveries(deliveries)
  const closed = sorted.filter((delivery) => delivery.status === 'closed')
  const row = (delivery: Delivery) => <DeliveryRow key={delivery.id} delivery={delivery} />
  return (
    <Screen>
      {deliveries.length === 0 && <NoDeliveries />}
      {sorted.filter((delivery) => delivery.status === 'open').map(row)}
      {closed.length > 0 && (
        <AppText variant="heading" accessibilityRole="header" style={styles.section}>
          Closed
        </AppText>
      )}
      {closed.map(row)}
    </Screen>
  )
}

function NoDeliveries() {
  const { settings, connected, syncing, problem, lastSync, syncNow } = useAppData()
  const action = { label: 'Try again', onPress: () => void syncNow({ announce: true }) }

  if (!settings) return <Message title="No server address" text={problemText.no_server_address} />
  if (lastSync) {
    return (
      <Message
        title="No deliveries"
        text="There is nothing to receive right now. New deliveries appear after a sync."
      />
    )
  }
  if (!syncing && !connected) {
    return (
      <Message
        title="Connect once to get started"
        text="This phone has no deliveries yet. Connect to Wi-Fi or mobile data to download them. After that, you can receive boxes offline."
        action={action}
      />
    )
  }
  if (!syncing && problem) {
    return <Message title="Deliveries not downloaded" text={problemText[problem]} action={action} />
  }
  return <Downloading />
}

function Downloading() {
  const colors = useColors()
  return (
    <View style={[styles.downloading, { backgroundColor: colors.surface, borderColor: colors.rule }]}>
      <ActivityIndicator aria-hidden color={colors.ink} />
      <AppText style={styles.grow}>Downloading deliveries</AppText>
    </View>
  )
}

function DeliveryRow({ delivery }: { delivery: Delivery }) {
  const colors = useColors()
  const { stacked } = useTextScale()
  const { scans } = useAppData()
  const router = useRouter()
  const boxes = getBoxes(delivery, scans)
  const status = delivery.status === 'open' ? 'Open' : 'Closed'
  const expected = formatDay(delivery.expectedOn)

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={speak([
        `${delivery.supplier}, ${delivery.id}, ${delivery.status}, expected ${expected}`,
        summarize(countBoxes(boxes)).join(', '),
      ])}
      onPress={() => router.navigate({ pathname: '/delivery/[id]', params: { id: delivery.id } })}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? colors.rule : colors.surface, borderColor: colors.rule },
      ]}
    >
      <View>
        <View style={!stacked && styles.title}>
          <AppText variant="heading" style={!stacked && styles.grow}>
            {delivery.supplier}
          </AppText>
          <AppText variant="smallStrong" color="inkMuted">
            {status}
          </AppText>
        </View>
        <AppText variant="small" color="inkMuted">
          {join([delivery.id, `Expected ${expected}`], stacked)}
        </AppText>
      </View>
      <BoxProgress boxes={boxes} height={16} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8 },
  row: { minHeight: 72, paddingHorizontal: 16, paddingVertical: 16, gap: 8, borderBottomWidth: 1 },
  title: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  grow: { flex: 1 },
  downloading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 24,
    borderBottomWidth: 1,
  },
})
