import { CameraView } from 'expo-camera'
import { StyleSheet, View } from 'react-native'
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
  return (
    <View accessible accessibilityLabel="Camera. Point it at one box label." style={styles.area}>
      <CameraView
        style={StyleSheet.absoluteFill}
        barcodeScannerSettings={{ barcodeTypes: ['code128'] }}
        onBarcodeScanned={({ data }) => onRead(data)}
        onMountError={onError}
      />
      <View style={[styles.edge, { borderColor: colors.guideEdge }]}>
        <View style={[styles.guide, { borderColor: colors.guide }]} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  area: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  edge: { width: '78%', aspectRatio: 3, borderWidth: 1, borderRadius: 4 },
  guide: { flex: 1, borderWidth: 3, borderRadius: 3 },
})
