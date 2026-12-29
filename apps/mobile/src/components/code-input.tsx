import { useRef, useState } from 'react'
import { Platform, StyleSheet, TextInput, type TextInputInstance, View } from 'react-native'
import { textStyles, useColors, useTextScale } from '../theme.ts'
import { AppText } from './app-text.tsx'
import { Button } from './button.tsx'

/**
 * Manual entry. `onSubmit` gets the trimmed code and returns true when the box was saved, which clears the field.
 * Otherwise the text stays, selected. Its `ScrollView` needs `keyboardShouldPersistTaps="handled"`.
 */
export function CodeInput({ onSubmit }: { onSubmit: (code: string) => boolean }) {
  const colors = useColors()
  const { stacked } = useTextScale()
  const input = useRef<TextInputInstance>(null)
  const [text, setText] = useState('')

  function submit() {
    input.current?.focus()
    if (onSubmit(text.trim())) setText('')
    else input.current?.setSelection(0, text.length)
  }

  return (
    <View style={styles.group}>
      <AppText variant="strong">Box code</AppText>
      <View style={stacked ? styles.column : styles.row}>
        <TextInput
          ref={input}
          // Missing from the types. Without it, large text on iOS grows more here than in `AppText`.
          {...{ dynamicTypeRamp: 'body' }}
          accessibilityLabel="Box code"
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          submitBehavior="submit"
          returnKeyType="done"
          placeholder="BOX-000101"
          placeholderTextColor={colors.inkMuted}
          // Android paints this as a solid color behind the text. iOS makes it transparent.
          selectionColor={Platform.OS === 'android' ? colors.rule : colors.ink}
          cursorColor={colors.ink}
          selectionHandleColor={colors.ink}
          autoCapitalize="characters"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          style={[
            styles.input,
            !stacked && styles.wide,
            {
              color: colors.ink,
              backgroundColor: colors.surface,
              borderColor: colors.outline,
              fontSize: textStyles.body.fontSize,
            },
          ]}
        />
        <Button label="Add box" height={64} onPress={submit} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  row: { flexDirection: 'row', gap: 12 },
  column: { gap: 12 },
  input: { minHeight: 64, paddingHorizontal: 16, borderWidth: 2, borderRadius: 8 },
  wide: { flex: 1 },
})
