import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router'
import { setBackgroundColorAsync } from 'expo-system-ui'
import { type ReactNode, useEffect } from 'react'
import { ScrollView, StatusBar, useColorScheme } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Message } from '../src/components/message.tsx'
import { textStyles, useColors } from '../src/theme.ts'
import { AppDataProvider, useAppData } from '../src/use-app-data.ts'

export default function RootLayout() {
  const colors = useColors()
  const dark = useColorScheme() === 'dark'

  // The window behind the screens, seen during a transition or a rotation.
  useEffect(() => {
    void setBackgroundColorAsync(colors.canvas)
  }, [colors])

  const base = dark ? DarkTheme : DefaultTheme
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.ink,
      background: colors.canvas,
      card: colors.surface,
      text: colors.ink,
      border: colors.rule,
    },
  }
  return (
    <ThemeProvider value={theme}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <AppDataProvider>
        <Stack
          screenOptions={{
            headerBackButtonDisplayMode: 'minimal',
            headerShadowVisible: false,
            // iOS 26 makes the header transparent, and the sync bar would slide under it.
            headerTransparent: false,
            headerStyle: { backgroundColor: colors.surface },
            headerTitleStyle: { fontSize: textStyles.heading.fontSize, fontWeight: textStyles.heading.fontWeight },
          }}
          screenLayout={({ children }) => <DatabaseGuard>{children}</DatabaseGuard>}
        >
          {/* Here and not in the screen, so that the title also shows when the guard replaces the screen. */}
          <Stack.Screen name="index" options={{ title: 'Deliveries' }} />
          <Stack.Screen name="delivery/[id]/index" options={({ route }) => ({ title: deliveryId(route) })} />
          <Stack.Screen
            name="delivery/[id]/review"
            options={({ route }) => ({ title: `Review ${deliveryId(route)}` })}
          />
          <Stack.Screen name="delivery/[id]/scan" options={({ route }) => ({ title: `Scan ${deliveryId(route)}` })} />
        </Stack>
      </AppDataProvider>
    </ThemeProvider>
  )
}

function deliveryId({ params }: { params?: object }) {
  return (params as { id: string }).id
}

/** Without the phone's database no screen can tell the truth, so all of them show the same message. */
function DatabaseGuard({ children }: { children: ReactNode }) {
  const { databaseFailed } = useAppData()
  const { bottom, left, right } = useSafeAreaInsets()
  if (!databaseFailed) return children
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: bottom, paddingLeft: left, paddingRight: right }}>
      <Message
        title="Cannot read saved deliveries"
        text="Close the app and open it again. Do not uninstall it, or unsent scans will be lost."
      />
    </ScrollView>
  )
}
