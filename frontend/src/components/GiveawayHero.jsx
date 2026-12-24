import { ArrowRight } from 'lucide-react'
import ticketArtwork from '../assets/giveaways/optimized/giveaway-ticket.webp'
import giftBoxArtwork from '../assets/giveaways/optimized/giveaway-gift-box.webp'
import styles from './GiveawayHero.module.css'

function GiveawayHero() {
  return (
    <section
      className={styles.hero}
      aria-labelledby="giveaway-hero-title"
    >
      <div className={`container ${styles.container}`}>
        <div className={styles.panel}>
          <div className={styles.content}>
            <p className={styles.eyebrow}>
              <span className={styles.eyebrowMark} aria-hidden="true" />
              VELOOP REWARDS <span className={styles.separator}>/</span> GIVEAWAYS
            </p>
            <h1 id="giveaway-hero-title" className={styles.title}>
              A more thoughtful
              <span className={styles.titleAccent}>giveaway experience.</span>
            </h1>
            <p className={styles.description}>
              Explore each giveaway and review its details before deciding
              whether to take part.
            </p>
            <a className={styles.cta} href="#giveaways">
              Explore giveaways
              <ArrowRight size={18} strokeWidth={1.8} aria-hidden="true" />
            </a>
          </div>

          <div className={styles.artwork} role="group" aria-label="Giveaway illustrations">
            <img
              className={styles.giftBox}
              src={giftBoxArtwork}
              alt="A purple gift box wrapped with a gold ribbon."
              width="1351"
              height="1164"
              loading="lazy"
              decoding="async"
            />
            <img
              className={styles.ticket}
              src={ticketArtwork}
              alt="A gold-and-navy giveaway ticket held in a hand."
              width="1402"
              height="1122"
              fetchPriority="high"
              decoding="async"
            />
          </div>
        </div>
      </div>
    </section>
  )
}

export default GiveawayHero
