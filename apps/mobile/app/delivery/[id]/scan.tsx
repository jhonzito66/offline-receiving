import type { Delivery } from '@offline-receiving/shared'
import { useCameraPermissions } from 'expo-camera'
import { useIsFocused, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  AppState,
  Keyboard,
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
import { CodeInput } from '../../../src/components/code-input.tsx'
import { DeliveryMissing } from '../../../src/components/delivery-missing.tsx'
import { Message } from '../../../src/components/message.tsx'
import { type ScanPanel, ScanResultPanel } from '../../../src/components/scan-result-panel.tsx'
import { Viewfinder } from '../../../src/components/viewfinder.tsx'
import { describeScan, isNewRead, type ScanAnswer } from '../../../src/scan.ts'
import { speakScanResult } from '../../../src/text.ts'
import { useColors, useTextScale } from '../../../src/theme.ts'
import { useAppData } from '../../../src/use-app-data.ts'

const READY: ScanPanel = {
  tone: 'ready',
  title: 'Point the camera at one box label',
  detail: 'Or type the code below.',
}

export default function ScanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { deliveries } = useAppData()
  const delivery = deliveries.find((item) => item.id === id)
  if (delivery) return <Scan delivery={delivery} />
  return (
    <ScrollView>
      <DeliveryMissing />
    </ScrollView>
  )
}

function Scan({ delivery }: { delivery: Delivery }) {
  const colors = useColors()
  const { stacked, large } = useTextScale()
  const { height } = useWindowDimensions()
  const { bottom, left, right } = useSafeAreaInsets()
  const { scans, saveBox } = useAppData()
  const keyboard = useKeyboardHeight()
  const scroll = useRef<ScrollViewInstance>(null)
  const lastReads = useRef(new Map<string, number>())
  const [last, setLast] = useState<{ answer: ScanAnswer; code: string } | null>(null)

  const typing = keyboard > 0
  // Little room above the keyboard: the result and the input matter more than the progress.
  const tight = typing && (large || height < 700)
  const closed = delivery.status === 'closed'
  const panel = last ? describeScan(last.answer, last.code, delivery.id, stacked) : READY

  function save(code: string): ScanAnswer {
    try {
      return saveBox(delivery.id, code)
    } catch {
      return { status: 'failed' }
    }
  }

  /** Returns true when the box was saved. */
  function submit(code: string) {
    const answer = save(code)
    const saved = answer.status === 'saved'
    // A typed code counts as read, so its label in front of the camera does not replace this answer.
    lastReads.current.set(code, Date.now())
    setLast({ answer, code })
    vibrate(saved)
    AccessibilityInfo.announceForAccessibility(speakScanResult(describeScan(answer, code, delivery.id, stacked)))
    return saved
  }

  function read(data: string) {
    const code = data.trim()
    if (isNewRead(lastReads.current, code, Date.now(), typing)) submit(code)
  }

  /** The input is last, so the end of the page is what must stay above the keyboard. */
  function showInput() {
    if (typing) scroll.current?.scrollToEnd({ animated: false })
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas, paddingBottom: keyboard }]}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        onLayout={showInput}
        onContentSizeChange={showInput}
        contentContainerStyle={[styles.content, typing && styles.typing, { paddingLeft: left, paddingRight: right }]}
      >
        {/* Mounted while typing, so the camera does not have to start again. */}
        <View aria-hidden={typing} style={[styles.camera, !large && styles.fill, typing && styles.collapsed]}>
          <CameraArea closed={closed} onRead={read} />
        </View>
        {(last || !closed) && <ScanResultPanel {...panel} />}
        <View style={[styles.entry, { paddingBottom: typing ? 16 : Math.max(16, bottom) }, tight && styles.tight]}>
          {!tight && <BoxProgress boxes={getBoxes(delivery, scans)} height={20} />}
          <CodeInput onSubmit={submit} />
        </View>
      </ScrollView>
    </View>
  )
}

function CameraArea({ closed, onRead }: { closed: boolean; onRead: (code: string) => void }) {
  const [permission, requestPermission, readPermission] = useCameraPermissions()
  const [failed, setFailed] = useState(false)
  const focused = useIsFocused()

  // The operator may come back from Settings, or from the app that was using the camera.
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      void readPermission()
      setFailed(false)
    })
    return () => listener.remove()
  }, [readPermission])

  if (closed) return <Message title="Delivery closed" text="No more boxes can be added." />
  if (!permission) return null
  if (!permission.granted) {
    return permission.canAskAgain ? (
      <Message
        title="Scan with the camera"
        text="Allow camera access, or type codes below."
        action={{ label: 'Allow camera', onPress: () => void requestPermission() }}
      />
    ) : (
      <Message
        title="Camera is off for this app"
        text="Turn it on in Settings, or type codes below."
        action={{ label: 'Open Settings', onPress: () => void Linking.openSettings() }}
      />
    )
  }
  if (failed) return <Message title="No camera available" text="Type codes below." />
  // Unmounted behind another screen, which turns the camera off.
  return focused && <Viewfinder onRead={onRead} onError={() => setFailed(true)} />
}

/** How much of the bottom of the screen the keyboard covers. 0 when it is closed. */
function useKeyboardHeight() {
  const { bottom } = useSafeAreaInsets()
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const ios = Platform.OS === 'ios'
    const listeners = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (event) =>
        // Android leaves out the navigation bar below the keyboard.
        setHeight(event.endCoordinates.height + (ios ? 0 : bottom)),
      ),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setHeight(0)),
    ]
    return () => listeners.forEach((listener) => listener.remove())
  }, [bottom])
  return height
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
  entry: { paddingHorizontal: 16, paddingTop: 16, gap: 16 },
  tight: { paddingTop: 8, paddingBottom: 8 },
})
