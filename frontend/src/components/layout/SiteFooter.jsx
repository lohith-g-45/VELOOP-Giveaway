import { Link } from 'react-router-dom'
import styles from './SiteFooter.module.css'

function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.footerInner}`}>
        <div><span>VELOOP Rewards</span><span className={styles.footerNote}>A rewards experience, thoughtfully made.</span></div>
        <nav className={styles.links} aria-label="Footer">
          <Link to="/#giveaways">Giveaways</Link>
          <Link to="/#faq-title">Rules & FAQ</Link>
          <a href="#legal-pending">Terms <small>(pending)</small></a>
          <a href="#legal-pending">Privacy <small>(pending)</small></a>
          <a href="#support-pending">Support <small>(pending)</small></a>
        </nav>
      </div>
      <p className={styles.pendingNote} id="legal-pending">Terms and Privacy pages are pending VELOOP policy confirmation.</p>
      <p className={styles.pendingNote} id="support-pending">Support destination pending confirmation; no support subscription or contact action is simulated.</p>
    </footer>
  )
}

export default SiteFooter
