import type { Delivery } from '@offline-receiving/shared'
import { useCameraPermissions } from 'expo-camera'
import { useIsFocused, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  AppState,
  Keyboard,
  type KeyboardMetrics,
  Linking,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { getBoxes } from '../../../src/boxes.ts'
import { BoxProgress } from '../../../src/components/box-strip.tsx'
import { Button } from '../../../src/components/button.tsx'
import { CodeInput } from '../../../src/components/code-input.tsx'
import { DeliveryMissing } from '../../../src/components/delivery-missing.tsx'
import { Message } from '../../../src/components/message.tsx'
import { type ScanPanel, ScanResultPanel } from '../../../src/components/scan-result-panel.tsx'
import { Screen } from '../../../src/components/screen.tsx'
import { Viewfinder } from '../../../src/components/viewfinder.tsx'
import { answerScan, describeScan, findTypedCode, isNewRead, noReads, type ScanAnswer, STOP_MS } from '../../../src/scan.ts'
import { speakScanResult } from '../../../src/text.ts'
import { useColors, useTextScale } from '../../../src/theme.ts'
import { useAppData } from '../../../src/use-app-data.ts'

const READY_CAMERA: ScanPanel = {
  tone: 'ready',
  title: 'Point the camera at one box label',
  detail: 'Or type the code below.',
}
const READY_TYPING: ScanPanel = {
  tone: 'ready',
  title: 'Type a box code',
  detail: 'It is printed on the box label.',
}

export default function ScanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { deliveries } = useAppData()
  const delivery = deliveries.find((item) => item.id === id)
  if (delivery) return <Scan delivery={delivery} />
  return (
    <Screen>
      <DeliveryMissing />
    </Screen>
  )
}

function Scan({ delivery }: { delivery: Delivery }) {
  const colors = useColors()
  const { stacked, large } = useTextScale()
  const { height } = useWindowDimensions()
  const { bottom, left, right } = useSafeAreaInsets()
  const { scans, saveBox } = useAppData()
  const camera = useCamera()
  const covered = useKeyboardCover()
  const scroll = useRef<ScrollViewInstance>(null)
  /** What stays in view when there is no room for both the result and the input. */
  const showing = useRef<'result' | 'input'>('input')
  const reads = useRef(noReads())
  const heldUntil = useRef(0)
  const [last, setLast] = useState<ScanAnswer | null>(null)

  const typing = covered > 0
  const room = height - covered
  // The result and the input matter more than the progress.
  const tight = typing && (stacked || room < 460)
  const closed = delivery.status === 'closed'
  const asking = !closed && !typing && (camera.state === 'ask' || camera.state === 'off')

  const stored =
    last?.result.status === 'saved'
      ? scans.findLast((scan) => scan.deliveryId === delivery.id && scan.barcode === last.code)
      : undefined
  const ready = typing || (camera.state !== 'on' && camera.state !== 'loading') ? READY_TYPING : READY_CAMERA
  const boxes = getBoxes(delivery, scans)
  const counted = boxes.find((box) => box.barcode === last?.code)?.cell === 'received'
  const panel = last ? describeScan(last, stored, delivery.id, stacked, counted) : ready

  // The answer to a saved scan may change after a sync. A newer scan on the panel stays: the strip shows this one.
  const rejected = stored?.status === 'rejected' && speakScanResult(panel)
  useEffect(() => {
    if (!rejected) return
    heldUntil.current = performance.now() + STOP_MS
    AccessibilityInfo.announceForAccessibility(rejected)
  }, [rejected])

  /** Returns true when the box was saved. */
  function submit(code: string, typed: boolean) {
    const answer = answerScan(code, typed, (barcode) => saveBox(delivery.id, barcode))
    const saved = answer.result.status === 'saved'
    const shown = describeScan(answer, undefined, delivery.id, stacked)
    const now = performance.now()
    // A typed code counts as read, so its label in front of the camera does not replace this answer.
    reads.current.answered.set(code, now)
    heldUntil.current = shown.tone === 'stop' ? now + STOP_MS : 0
    setLast(answer)
    vibrate(saved)
    AccessibilityInfo.announceForAccessibility(speakScanResult(shown))
    showing.current = 'result'
    keepInView()
    return saved
  }

  function read(data: string) {
    const code = data.trim()
    const now = performance.now()
    const listed = boxes.some((box) => box.barcode === code)
    if (isNewRead(reads.current, code, now, listed, typing || now < heldUntil.current)) submit(code, false)
  }

  function keepInView() {
    if (!typing) return
    if (tight && showing.current === 'result') scroll.current?.scrollTo({ y: 0, animated: false })
    else scroll.current?.scrollToEnd({ animated: false })
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas, paddingBottom: covered }]}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onLayout={keepInView}
        onContentSizeChange={keepInView}
        contentContainerStyle={[styles.content, typing && styles.typing, { paddingLeft: left, paddingRight: right }]}
      >
        {/* Mounted while typing, so the camera does not have to start again. */}
        <View aria-hidden={typing} style={[styles.camera, !large && styles.fill, typing && styles.collapsed]}>
          <CameraArea closed={closed} camera={camera} onRead={read} />
        </View>
        {typing && !tight && room >= 500 && camera.state === 'on' && (
          <View style={styles.back}>
            <Button label="Use camera" variant="secondary" height={48} onPress={() => Keyboard.dismiss()} />
          </View>
        )}
        {(last || !closed) && <ScanResultPanel {...panel} />}
        <View style={[styles.entry, { paddingBottom: typing ? 16 : Math.max(16, bottom) }, tight && styles.tight]}>
          {!tight && <BoxProgress boxes={boxes} height={20} />}
          {!closed && (
            <CodeInput
              variant={asking ? 'secondary' : 'primary'}
              onSubmit={(code) => submit(findTypedCode(code, delivery.boxes), true)}
              onEdit={() => {
                showing.current = 'input'
                keepInView()
              }}
            />
          )}
        </View>
      </ScrollView>
    </View>
  )
}

type Camera = ReturnType<typeof useCamera>

function useCamera() {
  const [permission, requestPermission, readPermission] = useCameraPermissions()
  const [failed, setFailed] = useState(false)

  // The operator may come back from Settings, or from the app that was using the camera.
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      void readPermission()
      setFailed(false)
    })
    return () => listener.remove()
  }, [readPermission])

  function getState() {
    if (!permission) return 'loading'
    if (!permission.granted) return permission.canAskAgain ? 'ask' : 'off'
    return failed ? 'failed' : 'on'
  }
  return { state: getState(), requestPermission, fail: () => setFailed(true) } as const
}

function CameraArea({ closed, camera, onRead }: { closed: boolean; camera: Camera; onRead: (code: string) => void }) {
  const focused = useIsFocused()
  if (closed) return <Message title="Delivery closed" text="No more boxes can be added." />
  switch (camera.state) {
    case 'loading':
      return null
    case 'ask':
      return (
        <Message
          title="Scan with the camera"
          text="Allow camera access, or type codes below."
          action={{ label: 'Allow camera', onPress: () => void camera.requestPermission() }}
        />
      )
    case 'off':
      return (
        <Message
          title="Camera is off for this app"
          text="Turn it on in Settings, or type codes below."
          action={{ label: 'Open Settings', onPress: () => void Linking.openSettings() }}
        />
      )
    case 'failed':
      return <Message title="No camera available" text="Type codes below." />
    case 'on':
      // No button opens a screen above this one, but a link to the app can. The camera must not read behind it.
      return focused && <Viewfinder onRead={onRead} onError={camera.fail} />
  }
}

/** How much of the bottom of the window the keyboard covers. 0 when it is closed or a hardware one is used. */
function useKeyboardCover() {
  const { height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  const [frame, setFrame] = useState<KeyboardMetrics | null>(null)
  useEffect(() => {
    const ios = Platform.OS === 'ios'
    const listeners = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (event) => setFrame(event.endCoordinates)),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setFrame(null)),
    ]
    return () => listeners.forEach((listener) => listener.remove())
  }, [])
  if (!frame) return 0
  // Android leaves out the navigation bar below the keyboard.
  if (Platform.OS === 'android') return frame.height + bottom
  return Math.max(0, Math.min(frame.height, height - frame.screenY))
}

/** One pulse when saved, two when not. The pattern means different things on each platform. */
function vibrate(saved: boolean) {
  if (Platform.OS === 'ios') Vibration.vibrate(saved ? undefined : [0, 600])
  else Vibration.vibrate(saved ? 60 : [0, 180, 120, 180])
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1 },
  // At the end, so that a longer result does not move the input.
  typing: { justifyContent: 'flex-end' },
  camera: { minHeight: 160 },
  fill: { flexGrow: 1 },
  collapsed: { flexGrow: 0, minHeight: 0, height: 0, overflow: 'hidden' },
  back: { padding: 16 },
  entry: { paddingHorizontal: 16, paddingTop: 16, gap: 16 },
  tight: { paddingTop: 8, paddingBottom: 8 },
})
