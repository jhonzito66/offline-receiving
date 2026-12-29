import { StyleSheet, View } from 'react-native'
import type { BoxStatus } from '../boxes.ts'
import { statusWords } from '../text.ts'
import { AppText } from './app-text.tsx'
import { BoxMark } from './box-mark.tsx'

/** Finished work is quiet: only pending and rejected have a colored word. */
export function StatusLabel({ status }: { status: BoxStatus | 'match' }) {
  return (
    <View style={styles.row}>
      <BoxMark status={status} />
      <AppText variant="smallStrong" color={status === 'pending' || status === 'rejected' ? status : 'inkMuted'}>
        {statusWords[status]}
      </AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
})
