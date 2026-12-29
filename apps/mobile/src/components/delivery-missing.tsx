import { useEffect, useState } from 'react'
import { StyleSheet } from 'react-native'
import { useAppData } from '../use-app-data.ts'
import { AppText } from './app-text.tsx'
import { Message } from './message.tsx'

/** Instead of a delivery that is not on this phone. A sync may be bringing it. */
export function DeliveryMissing() {
  const { syncing } = useAppData()
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 200)
    return () => clearTimeout(timer)
  }, [])

  if (!syncing) return <Message title="Delivery not found" text="It is not on this phone. Sync to check for it." />
  return late && <AppText style={styles.loading}>Loading delivery</AppText>
}

const styles = StyleSheet.create({
  loading: { paddingHorizontal: 16, paddingVertical: 24 },
})
