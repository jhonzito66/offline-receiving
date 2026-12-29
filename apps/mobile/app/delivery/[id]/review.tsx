import { type CloseResponse, compare } from '@offline-receiving/shared'
import { useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Alert, StyleSheet, Text, View } from 'react-native'
import { ApiError, type ApiErrorKind, closeDelivery } from '../../../src/api.ts'
import { getBoxes } from '../../../src/boxes.ts'
import { describeClose, describeCloseFailure, getMissingBoxes, mayBeClosed } from '../../../src/closing.ts'
import { AppText } from '../../../src/components/app-text.tsx'
import { BoxRow } from '../../../src/components/box-row.tsx'
import { Button } from '../../../src/components/button.tsx'
import { DeliveryMissing } from '../../../src/components/delivery-missing.tsx'
import { DifferenceRow } from '../../../src/components/difference-row.tsx'
import { Screen } from '../../../src/components/screen.tsx'
import { SectionTitle } from '../../../src/components/section-title.tsx'
import { count, formatDateTime, speak } from '../../../src/text.ts'
import { useColors } from '../../../src/theme.ts'
import { useAppData } from '../../../src/use-app-data.ts'

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { deliveries, scans, lastSync, connected, settings, syncNow, saveClosed } = useAppData()
  const colors = useColors()
  const [answer, setAnswer] = useState<CloseResponse | null>(null)
  /** Why the last attempt failed, and the last sync at that moment. */
  const [failed, setFailed] = useState<{ problem: ApiErrorKind; lastSync: string | null } | null>(null)
  const [closing, setClosing] = useState(false)
  /** From the first tap to the answer. State would change too late to stop a second tap. */
  const busy = useRef(false)
  const told = useRef(false)
  const latestSync = useRef(lastSync)

  const delivery = deliveries.find((item) => item.id === id)
  const closedLocally = delivery?.status === 'closed'

  useEffect(() => {
    latestSync.current = lastSync
  }, [lastSync])

  // The answer was lost, and a sync shows that the delivery did close.
  useEffect(() => {
    if (closedLocally && failed && mayBeClosed(failed.problem)) announceClosed(id, told)
  }, [closedLocally, failed, id])

  if (!delivery) {
    return (
      <Screen>
        <DeliveryMissing />
      </Screen>
    )
  }

  const products = compare(delivery.invoiceLines, delivery.boxes)
  const differences = products.filter((item) => item.result !== 'match')
  const matches = products.filter((item) => item.result === 'match')
  const boxes = getBoxes(delivery, scans)
  const missing = getMissingBoxes(boxes)
  const notReceived = missing.filter((box) => box.status !== 'pending')
  /** Rejected, but not missing from stock, so in no other section. */
  const attention = boxes.filter((box) => box.status === 'rejected' && !missing.includes(box))
  const pending = boxes.filter((box) => box.status === 'pending')

  // The answer comes first: storing it on this phone may have failed.
  const closedAt = answer?.closedAt ?? delivery.closedAt
  const closedWithDifferences = answer?.closedWithDifferences ?? delivery.closedWithDifferences
  const { failure, reason, blocked, confirmation } = describeClose({
    differing: differences.length,
    missing: missing.length,
    rejected: missing.filter((box) => box.status === 'rejected').length,
    pending: pending.length,
    // A connection lost during the request does not change the text until the answer.
    connected: connected || closing,
    hasServer: settings !== null,
    problem: failed?.problem ?? null,
    foundOpen: failed !== null && lastSync !== failed.lastSync,
  })
  const label = confirmation ? 'Close with differences' : 'Close delivery'

  async function close(acceptDifferences: boolean) {
    if (!settings) return
    setClosing(true)
    let problem: ApiErrorKind | null = null
    try {
      const closed = await closeDelivery(settings, id, acceptDifferences)
      setAnswer(closed)
      saveClosed(id, closed)
      announceClosed(id, told)
    } catch (error) {
      problem = error instanceof ApiError ? error.kind : 'unreachable'
      setFailed({ problem, lastSync: latestSync.current })
      const { title, text } = describeCloseFailure(problem)
      AccessibilityInfo.announceForAccessibility(speak([title, text]))
    }
    // Also after a failure: it brings the differences the server found, or shows whether the delivery closed.
    const refresh = syncNow()
    // The operator must see those differences before accepting them.
    if (problem === 'differences_not_accepted') await refresh
    setClosing(false)
    busy.current = false
  }

  function onClose() {
    if (busy.current) return
    busy.current = true
    if (!confirmation) return void close(false)
    const release = () => {
      busy.current = false
    }
    Alert.alert(
      `Close ${id} with differences?`,
      confirmation,
      [
        { text: 'Go back', style: 'cancel', onPress: release },
        { text: label, onPress: () => void close(true) },
      ],
      { cancelable: true, onDismiss: release },
    )
  }

  return (
    <Screen
      footer={
        closedAt ? (
          <>
            <AppText variant="heading">{`Closed on ${formatDateTime(closedAt)}`}</AppText>
            {closedWithDifferences && <AppText>Closed with differences</AppText>}
          </>
        ) : (
          <>
            {failure && (
              <View style={[styles.failure, { backgroundColor: colors.attentionTint }]}>
                <AppText>
                  <Text style={{ fontWeight: '700' }}>{failure.title}</Text> {failure.text}
                </AppText>
              </View>
            )}
            {reason !== '' && <AppText>{reason}</AppText>}
            <Button
              label={label}
              height={72}
              busyLabel={closing && 'Closing'}
              disabled={blocked && !closing}
              onPress={onClose}
            />
          </>
        )
      }
    >
      {differences.length > 0 && (
        <SectionTitle>{count('product differs', 'products differ', differences.length)}</SectionTitle>
      )}
      {differences.map((item) => (
        <DifferenceRow key={item.productCode} item={item} />
      ))}

      {delivery.boxes.length === 0 && <AppText style={styles.empty}>This packing list has no boxes.</AppText>}
      {delivery.boxes.length > 0 && missing.length === 0 && <SectionTitle>All boxes received</SectionTitle>}
      {notReceived.length > 0 && (
        <SectionTitle>{`${count('box', 'boxes', notReceived.length)} not received`}</SectionTitle>
      )}
      {notReceived.map((box) => (
        <BoxRow key={box.barcode} box={box} />
      ))}

      {attention.length > 0 && <SectionTitle>Needs attention</SectionTitle>}
      {attention.map((box) => (
        <BoxRow key={box.barcode} box={box} />
      ))}

      {pending.length > 0 && <SectionTitle>{`${count('box', 'boxes', pending.length)} pending`}</SectionTitle>}
      {pending.map((box) => (
        <BoxRow key={box.barcode} box={box} />
      ))}

      {matches.length > 0 && (
        <SectionTitle>
          {differences.length > 0
            ? count('product matches', 'products match', matches.length)
            : 'Invoice and packing list match'}
        </SectionTitle>
      )}
      {matches.map((item) => (
        <DifferenceRow key={item.productCode} item={item} />
      ))}
    </Screen>
  )
}

/** Once, although both the answer and a sync can show it. */
function announceClosed(id: string, told: { current: boolean }) {
  if (told.current) return
  told.current = true
  // After the announcement of the sync that showed it, or that one would cut this one off.
  setTimeout(() => AccessibilityInfo.announceForAccessibilityWithOptions(`Delivery ${id} closed.`, { queue: true }))
}

const styles = StyleSheet.create({
  failure: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 4 },
  empty: { paddingHorizontal: 16, paddingTop: 24 },
})
