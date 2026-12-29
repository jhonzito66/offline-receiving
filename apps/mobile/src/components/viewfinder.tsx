import { CameraView } from 'expo-camera'
import { useRef } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { useColors } from '../theme.ts'

interface Props {
  /** Called many times a second while a label is in view. */
  onRead: (code: string) => void
  /** The camera did not start. */
  onError: () => void
}

/** Camera with an aiming guide. It fills its parent and needs the camera permission. */
export function Viewfinder({ onRead, onError }: Props) {
  const colors = useColors()
  const camera = useRef<CameraView>(null)

  /** An iPhone simulator has no camera, and says it is ready instead of failing. */
  async function checkCamera() {
    if (Platform.OS !== 'ios') return
    const lenses = await camera.current?.getAvailableLensesAsync()
    if (lenses?.length === 0) onError()
  }

  return (
    <View accessible accessibilityLabel="Camera. Point it at one box label." style={[styles.area, { backgroundColor: colors.guideEdge }]}>
      <CameraView
        ref={camera}
        style={StyleSheet.absoluteFill}
        barcodeScannerSettings={{ barcodeTypes: ['code128'] }}
        onBarcodeScanned={({ data }) => onRead(data)}
        onMountError={onError}
        onCameraReady={() => void checkCamera().catch(() => {})}
      />
      <View style={[styles.edge, { borderColor: colors.guideEdge }]}>
        <View style={[styles.guide, { borderColor: colors.guide }]} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  area: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  // The ratio is on the inner view, because a maximum width does not change a height that comes from a ratio.
  edge: { width: '78%', maxWidth: 360, borderWidth: 1, borderRadius: 4 },
  guide: { aspectRatio: 3, borderWidth: 3, borderRadius: 3 },
})
