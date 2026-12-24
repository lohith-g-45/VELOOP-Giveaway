import { useEffect, useState } from 'react'
import { Gift } from 'lucide-react'
import styles from './GiveawayInitialLoader.module.css'

const messages = [
  'Preparing the reward shelf',
  'Checking giveaway availability',
  'Getting the rules ready',
]

export default function GiveawayInitialLoader({ children }) {
  const [ready, setReady] = useState(false)
  const [messageIndex, setMessageIndex] = useState(0)

  useEffect(() => {
    const messageTimer = setInterval(() => {
      setMessageIndex((index) => (index + 1) % messages.length)
    }, 900)
    const readyTimer = setTimeout(() => setReady(true), 1200)
    return () => {
      clearInterval(messageTimer)
      clearTimeout(readyTimer)
    }
  }, [])

  if (!ready) {
    return (
      <div className={styles.loader} role="status" aria-live="polite">
        <div className={styles.mark} aria-hidden="true">
          <Gift size={34} strokeWidth={1.7} />
        </div>
        <p className={styles.brand}>VELOOP REWARDS</p>
        <p className={styles.message}>{messages[messageIndex]}</p>
        <div className={styles.progress} aria-hidden="true"><span /></div>
      </div>
    )
  }

  return children
}
