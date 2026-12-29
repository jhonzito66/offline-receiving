import type { ExpoConfig } from 'expo/config'

const config: ExpoConfig = {
  name: 'Offline Receiving',
  slug: 'offline-receiving',
  scheme: 'offline-receiving',
  version: '0.0.0',
  platforms: ['ios', 'android'],
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: 'com.example.offlinereceiving',
    infoPlist: { NSLocalNetworkUsageDescription: 'The app sends scans to the receiving server on this network.' },
  },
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
    // It is read by prebuild, so run `ALLOW_HTTP=1 npx expo prebuild -p android` before the build.
    ['expo-build-properties', { android: { usesCleartextTraffic: process.env.ALLOW_HTTP === '1' } }],
  ],
}

export default config
