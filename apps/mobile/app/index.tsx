import { MAX_SCANS_PER_SYNC } from '@offline-receiving/shared'
import { Stack } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'

export default function DeliveriesScreen() {
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'Deliveries' }} />
      <Text style={styles.text}>Up to {MAX_SCANS_PER_SYNC} scans are sent in each sync.</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: 24 },
  text: { fontSize: 18, textAlign: 'center' },
})
