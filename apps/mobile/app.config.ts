import type { ExpoConfig } from 'expo/config'

const config: ExpoConfig = {
  name: 'Offline Receiving',
  slug: 'offline-receiving',
  scheme: 'offline-receiving',
  version: '0.0.0',
  platforms: ['ios', 'android'],
  userInterfaceStyle: 'automatic',
  ios: { bundleIdentifier: 'com.example.offlinereceiving' },
  android: { package: 'com.example.offlinereceiving' },
  plugins: [
    'expo-router',
    'expo-sqlite',
    [
      'expo-camera',
      {
        cameraPermission: 'The camera reads the barcode on each box.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    // Android release builds block plain HTTP. ALLOW_HTTP=1 is only for testing one against a local API.
    ['expo-build-properties', { android: { usesCleartextTraffic: process.env.ALLOW_HTTP === '1' } }],
  ],
}

export default config
