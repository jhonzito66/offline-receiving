import { type TextStyle, useColorScheme, useWindowDimensions } from 'react-native'

/** Contrast for each pair is in `specs/01-mvp/design.md`. */
const light = {
  canvas: '#EEF1F0',
  surface: '#FFFFFF',
  ink: '#101615',
  inkMuted: '#4A5553',
  onInk: '#FFFFFF',
  outline: '#6A7573',
  rule: '#C5CDCB',
  pending: '#1D4FB8',
  synced: '#0B6B43',
  rejected: '#B3211B',
  attention: '#7A4B00',
  attentionTint: '#FBEBC8',
  onStatus: '#FFFFFF',
  // The same in both themes, so the meaning of a scan result never shifts.
  panelSaved: '#1D4FB8',
  panelNotice: '#7A4B00',
  panelStop: '#B3211B',
  onPanel: '#FFFFFF',
  // Drawn over the camera picture.
  guide: '#FFFFFF',
  guideEdge: '#000000',
}

export type Colors = typeof light
export type ColorToken = keyof Colors

const dark: Colors = {
  ...light,
  canvas: '#0C1110',
  surface: '#171E1C',
  ink: '#F1F5F4',
  inkMuted: '#AAB6B3',
  onInk: '#101615',
  outline: '#84918E',
  rule: '#36413E',
  pending: '#9DBBFF',
  synced: '#7FD6A8',
  rejected: '#FF9C94',
  attention: '#F2C063',
  attentionTint: '#3F2E0C',
  onStatus: '#0C1110',
}

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light
}

export const textStyles = {
  code: { fontSize: 34, lineHeight: 40, fontWeight: '400' },
  count: { fontSize: 28, lineHeight: 34, fontWeight: '800' },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' },
  strong: { fontSize: 17, lineHeight: 24, fontWeight: '700' },
  small: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  smallStrong: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
} satisfies Record<string, TextStyle>

/**
 * `stacked`: rows become columns. `large`: the text is so large that rows no longer fit.
 * `scrollAll`: the sync bar and the footer scroll with the content, or they would cover it. Also on a short screen.
 */
export function useTextScale() {
  const { fontScale, height } = useWindowDimensions()
  const large = fontScale >= 1.6
  return { stacked: fontScale >= 1.3, large, scrollAll: large || height / fontScale < 500 }
}
