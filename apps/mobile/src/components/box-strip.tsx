import { Fragment, useEffect, useState } from 'react'
import { AccessibilityInfo, StyleSheet, Text, type TextStyle, View } from 'react-native'
import { type Box, type CellState, countBoxes, getCellDelays } from '../boxes.ts'
import { summarize } from '../text.ts'
import { useColors, useTextScale } from '../theme.ts'
import { AppText } from './app-text.tsx'
import { BoxMark } from './box-mark.tsx'

/** With more, a cell on a 360 dp screen is too narrow for its shape to be seen. */
const MAX_CELLS = 20
const SEGMENTS: CellState[] = ['received', 'pending', 'rejected', 'not_received']

interface Props {
  boxes: Box[]
  /** 32 on Delivery, 20 on Scan, 16 on Deliveries. */
  height: 32 | 20 | 16
}

/** One cell per box on the packing list. Hidden from screen readers, so always put the summary next to it. */
export function BoxStrip({ boxes, height }: Props) {
  const reduceMotion = useReduceMotion()
  const cells = boxes.filter((box) => box.listed).map((box) => box.cell)
  const [drawn, setDrawn] = useState({ cells, delays: [] as number[] })
  if (drawn.cells.join() !== cells.join()) setDrawn({ cells, delays: getCellDelays(drawn.cells, cells) })

  if (cells.length > MAX_CELLS) {
    return (
      <View aria-hidden style={styles.strip}>
        {SEGMENTS.map((state) => {
          const size = cells.filter((cell) => cell === state).length
          return size > 0 && <BoxMark key={state} status={state} style={{ height, flex: size, minWidth: 12 }} />
        })}
      </View>
    )
  }
  return (
    <View aria-hidden style={styles.strip}>
      {cells.map((cell, index) => (
        <BoxMark
          key={index}
          status={cell}
          style={{ height, flex: 1 }}
          delay={drawn.delays[index]}
          animated={!reduceMotion}
        />
      ))}
    </View>
  )
}

/** The strip with its summary below, for Deliveries and Scan. */
export function BoxProgress({ boxes, height }: Props) {
  return (
    <View style={styles.progress}>
      <BoxStrip boxes={boxes} height={height} />
      <BoxSummary boxes={boxes} show={['received', 'pending', 'rejected']} />
    </View>
  )
}

/** The counts to `show`, in that order. Except for received, only those that are not zero. */
export function BoxSummary({ boxes, show }: { boxes: Box[]; show: CellState[] }) {
  const colors = useColors()
  const { stacked } = useTextScale()
  const counts = countBoxes(boxes)
  const facts: Record<CellState, [text: string | false, style: TextStyle]> = {
    received: [summarize(counts)[0], { fontWeight: '600' }],
    pending: [counts.pending > 0 && `${counts.pending} pending`, { fontWeight: '600', color: colors.pending }],
    rejected: [counts.rejected > 0 && `${counts.rejected} rejected`, { fontWeight: '600', color: colors.rejected }],
    not_received: [counts.notReceived > 0 && `${counts.notReceived} not received`, { color: colors.inkMuted }],
  }
  const shown = show.filter((state) => facts[state][0])
  if (shown.length === 0) return null
  return (
    <AppText variant="small" accessibilityLabel={shown.map((state) => facts[state][0]).join(', ')}>
      {shown.map((state, index) => (
        <Fragment key={state}>
          {index > 0 && (stacked ? '\n' : ' · ')}
          <Text style={facts[state][1]}>{facts[state][0]}</Text>
        </Fragment>
      ))}
    </AppText>
  )
}

function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(false)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion)
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion)
    return () => listener.remove()
  }, [])
  return reduceMotion
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', gap: 4 },
  progress: { gap: 8 },
})
