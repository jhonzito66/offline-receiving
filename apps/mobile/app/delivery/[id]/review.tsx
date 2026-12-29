import { type CloseResponse, compare } from '@offline-receiving/shared'
import { useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { AccessibilityInfo, Alert } from 'react-native'
import { ApiError, type ApiErrorKind, closeDelivery } from '../../../src/api.ts'
import { countBoxes, getBoxes } from '../../../src/boxes.ts'
import { describeClose, describeCloseProblem, getMissingBoxes } from '../../../src/closing.ts'
import { AppText } from '../../../src/components/app-text.tsx'
import { BoxRow } from '../../../src/components/box-row.tsx'
import { Button } from '../../../src/components/button.tsx'
import { DeliveryMissing } from '../../../src/components/delivery-missing.tsx'
import { DifferenceRow } from '../../../src/components/difference-row.tsx'
import { Screen } from '../../../src/components/screen.tsx'
import { SectionTitle } from '../../../src/components/section-title.tsx'
import { count, formatDateTime } from '../../../src/text.ts'
import { useAppData } from '../../../src/use-app-data.ts'

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { deliveries, scans, connected, settings, syncNow } = useAppData()
  const [answer, setAnswer] = useState<CloseResponse | null>(null)
  const [problem, setProblem] = useState<ApiErrorKind | null>(null)
  const [closing, setClosing] = useState(false)
  /** From the first tap to the answer. State would change too late to stop a second tap. */
  const busy = useRef(false)

  const delivery = deliveries.find((item) => item.id === id)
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

  // The answer comes first: the local copy changes only after a sync.
  const closedAt = answer?.closedAt ?? delivery.closedAt
  const closedWithDifferences = answer?.closedWithDifferences ?? delivery.closedWithDifferences
  const { reason, blocked, confirmation } = describeClose({
    differing: differences.length,
    missing: missing.length,
    pending: countBoxes(boxes).pending,
    connected,
    hasServer: settings !== null,
    problem,
  })
  const label = confirmation ? 'Close with differences' : 'Close delivery'

  async function close(acceptDifferences: boolean) {
    if (!settings) return
    setClosing(true)
    try {
      setAnswer(await closeDelivery(settings, id, acceptDifferences))
      AccessibilityInfo.announceForAccessibility(`Delivery ${id} closed.`)
    } catch (error) {
      const kind = error instanceof ApiError ? error.kind : 'unreachable'
      setProblem(kind)
      AccessibilityInfo.announceForAccessibility(describeCloseProblem(kind))
    }
    setClosing(false)
    busy.current = false
    // Also after a failure: it brings the differences the server found, or shows that the delivery is closed after all.
    void syncNow()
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
            <AppText variant="strong">{`Closed on ${formatDateTime(closedAt)}.`}</AppText>
            {closedWithDifferences && <AppText>Closed with differences.</AppText>}
          </>
        ) : (
          <>
            <AppText>{reason}</AppText>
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
      <SectionTitle>
        {differences.length > 0
          ? count('product differs', 'products differ', differences.length)
          : 'Invoice and packing list match'}
      </SectionTitle>
      {differences.map((item) => (
        <DifferenceRow key={item.productCode} item={item} />
      ))}

      <SectionTitle>
        {missing.length > 0 ? `${count('box', 'boxes', missing.length)} not received` : 'All boxes received'}
      </SectionTitle>
      {missing.map((box) => (
        <BoxRow key={box.barcode} box={box} />
      ))}

      {matches.length > 0 && (
        <SectionTitle>{count('product matches', 'products match', matches.length)}</SectionTitle>
      )}
      {matches.map((item) => (
        <DifferenceRow key={item.productCode} item={item} />
      ))}
    </Screen>
  )
}
