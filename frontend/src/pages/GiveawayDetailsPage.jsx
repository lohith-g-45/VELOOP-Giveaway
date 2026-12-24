import { useEffect, useState } from 'react'
import { ArrowLeft, BadgeCheck, Clock3, Gift, ShieldCheck, Users } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { giveaways, getGiveawayStatus } from '../data/giveaways.js'
import styles from './GiveawayDetailsPage.module.css'
import { giveawayApi } from '../services/api.js'

function useCurrentTime() {
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  return now
}

function formatDate(value) {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function formatDuration(duration) {
  const days = Math.floor(duration / 86400000)
  const hours = Math.floor(duration / 3600000) % 24
  const minutes = Math.floor(duration / 60000) % 60
  const seconds = Math.floor(duration / 1000) % 60
  return `${days}d ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`
}

function DetailCountdown({ giveaway, status }) {
  const getRemaining = () => {
    const target = Date.parse(status === 'UPCOMING' ? giveaway.startAt : giveaway.endAt)
    return Number.isFinite(target) ? Math.max(0, target - Date.now()) : 0
  }
  const [remaining, setRemaining] = useState(getRemaining)

  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining(getRemaining())
    }, 1000)
    return () => clearInterval(timer)
  }, [giveaway, status])

  if (status === 'ENDED' || status === 'ARCHIVED') return <span>Event ended</span>
  if (remaining === 0) return <span>Checking event status…</span>
  return <span>{status === 'UPCOMING' ? 'Starts in ' : 'Ends in '}{formatDuration(remaining)}</span>
}

function GiveawayDetailsPage() {
  const { id } = useParams()
  const staticGiveaway = giveaways.find((item) => item.id === id)
  const [liveGiveaway, setLiveGiveaway] = useState(null)
  const [apiStatus, setApiStatus] = useState('loading')
  const [liveWinners, setLiveWinners] = useState([])
  const [winnersStatus, setWinnersStatus] = useState('idle')
  const [retry, setRetry] = useState(0)
  const now = useCurrentTime()

  useEffect(() => {
    let active = true
    setApiStatus('loading')
    setLiveGiveaway(null)
    giveawayApi.details(id)
      .then((data) => {
        if (active) {
          setLiveGiveaway(data)
          setApiStatus('connected')
        }
      })
      .catch((error) => {
        if (active) setApiStatus(error.code === 'GIVEAWAY_NOT_FOUND' ? 'notFound' : 'unavailable')
      })
    return () => { active = false }
  }, [id, retry])

  useEffect(() => {
    let active = true
    if (!liveGiveaway?.winnersPublished) {
      setWinnersStatus('idle')
      setLiveWinners([])
      return () => { active = false }
    }

    setWinnersStatus('loading')
    giveawayApi.winners(liveGiveaway.slug)
      .then((data) => {
        if (!active) return
        if (!Array.isArray(data?.items)) throw new Error('Invalid winners response.')
        setLiveWinners(data.items)
        setWinnersStatus('loaded')
      })
      .catch((error) => {
        if (!active) return
        if (error.code === 'WINNERS_NOT_FINALIZED') {
          setLiveWinners([])
          setWinnersStatus('notFinalized')
        } else {
          setWinnersStatus('unavailable')
        }
      })
    return () => { active = false }
  }, [liveGiveaway])

  if (apiStatus === 'loading') {
    return (
      <section className={`container ${styles.page}`} aria-live="polite" aria-busy="true">
        <div className={styles.panel}>
          <p className={styles.eyebrow}>GIVEAWAY</p>
          <h1>Checking giveaway records…</h1>
          <p>Loading the latest published details.</p>
        </div>
      </section>
    )
  }

  if (apiStatus === 'notFound' || (apiStatus === 'connected' && !liveGiveaway)) {
    return (
      <section className={`container ${styles.page}`} aria-labelledby="missing-title">
        <div className={styles.panel}>
          <p className={styles.eyebrow}>GIVEAWAY</p>
          <h1 id="missing-title">Giveaway not found</h1>
          <Link className={styles.homeLink} to="/">Return to Giveaway Home</Link>
        </div>
      </section>
    )
  }

  if (apiStatus === 'unavailable' && !staticGiveaway) {
    return (
      <section className={`container ${styles.page}`} aria-labelledby="unavailable-title">
        <div className={styles.panel}>
          <p className={styles.eyebrow}>GIVEAWAY</p>
          <h1 id="unavailable-title">Giveaway details are unavailable</h1>
          <p>The backend could not confirm this giveaway. No demo details are available for this link.</p>
          <button className={styles.retry} type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button>
        </div>
      </section>
    )
  }

  const isDemo = apiStatus === 'unavailable'
  const giveaway = isDemo ? staticGiveaway : liveGiveaway
  const prize = isDemo ? null : giveaway.prizes?.[0]
  const displayName = isDemo ? giveaway.name : prize?.name || giveaway.title
  const displayDescription = isDemo ? giveaway.description : prize?.description || giveaway.description
  const status = isDemo ? getGiveawayStatus(giveaway, now) : giveaway.status
  const startAt = giveaway.startAt
  const endAt = giveaway.endAt
  const participantLabel = isDemo
    ? `${giveaway.participants} demo participants`
    : Number.isSafeInteger(giveaway.participantCount)
      ? `${giveaway.participantCount.toLocaleString()} confirmed participants`
      : 'Participation count unavailable'
  const winnerCount = isDemo ? giveaway.winners : prize?.winnerCount
  const entryAmount = isDemo ? giveaway.fee : prize?.entryAmount
  const entryCurrency = isDemo ? giveaway.currency : prize?.entryCurrency
  const prizeType = isDemo ? giveaway.prizeType : prize?.prizeType
  const winnersPublished = isDemo ? giveaway.winnersPublished : giveaway.winnersPublished === true
  const rules = isDemo ? giveaway.rules : giveaway.rules || []
  const eligibility = giveaway.eligibility || 'Eligibility information has not been published.'

  const statusDescription = {
    ACTIVE: isDemo
      ? 'This demo event is shown as live. The authoritative platform would validate participation server-side.'
      : 'The backend currently marks this giveaway as active. Participation still requires configured account and wallet integrations.',
    UPCOMING: isDemo
      ? 'This demo event has not started. Participation is not available before its configured start.'
      : 'The backend currently marks this giveaway as upcoming.',
    ENDED: winnersPublished
      ? 'This event has ended and published winner information is available.'
      : 'This event has ended, but winner information has not been published.',
    ARCHIVED: 'This giveaway is archived and no longer accepts participation.',
  }[status]

  return (
    <section className={`container ${styles.page}`} aria-labelledby="details-title">
      <Link className={styles.back} to="/"><ArrowLeft size={16} /> Back to giveaways</Link>
      <div className={styles.detailGrid}>
        <div className={styles.imagePanel}>
          <span className={styles.badge}>EXCLUSIVE GIVEAWAY</span>
          {isDemo && giveaway.image
            ? <img src={giveaway.image} alt={`${displayName} prize`} />
            : <div className={styles.imagePlaceholder} role="img" aria-label={`${displayName} prize image unavailable`}><Gift size={56} /></div>}
        </div>
        <div className={styles.content}>
          <p className={styles.eyebrow}>{status} / {isDemo ? giveaway.category : prizeType || 'GIVEAWAY'}</p>
          <h1 id="details-title">{displayName}</h1>
          <p className={styles.description}>{displayDescription} Review the details below before deciding whether to take part.</p>
          <p className={styles.apiStatus} role="status">
            {isDemo
              ? 'Live API unavailable. Showing clearly marked demonstration content.'
              : 'This giveaway configuration is supplied by the backend.'}
          </p>
          <div className={styles.statusPanel}>
            <strong><Clock3 size={17} /> <DetailCountdown giveaway={giveaway} status={status} /></strong>
            <p>{statusDescription}</p>
          </div>
          <div className={styles.facts}>
            <span><Users size={17} /> {participantLabel}</span>
            <span><BadgeCheck size={17} /> {winnerCount ?? 'Winner count unavailable'}{winnerCount == null ? '' : ` configured winner${winnerCount === 1 ? '' : 's'}`}</span>
            <span><ShieldCheck size={17} /> Prize type: {prizeType || 'Not specified'}</span>
          </div>
          <div className={styles.fee}>
            <span>Entry requirement</span>
            <strong>{entryAmount == null ? 'Not configured' : `${entryAmount.toLocaleString()} ${entryCurrency}`}</strong>
          </div>
          <div className={styles.actionPanel}>
            <button className={styles.join} type="button" disabled>
              {isDemo ? 'Demo only — account unavailable' : 'Participation unavailable'}
            </button>
            <p>{isDemo
              ? 'No authentication, wallet deduction, participation record or successful entry is created.'
              : 'VELOOP authentication and wallet integrations are not configured. No fee is deducted and no entry is recorded.'}</p>
          </div>
        </div>
      </div>

      <div className={styles.informationGrid}>
        <section className={styles.rules} aria-labelledby="prize-information-title">
          <h2 id="prize-information-title">Prize information</h2>
          <dl className={styles.infoList}>
            <div><dt>Event starts</dt><dd>{formatDate(startAt)}</dd></div>
            <div><dt>Event ends</dt><dd>{formatDate(endAt)}</dd></div>
            <div><dt>Eligibility</dt><dd>{eligibility}</dd></div>
            <div><dt>Winner information</dt><dd>{winnersPublished ? 'Published winner records are shown below.' : 'Published only after authorized winner finalization.'}</dd></div>
          </dl>
        </section>
        <section className={styles.rules} aria-labelledby="how-works-title">
          <h2 id="how-works-title">How this giveaway works</h2>
          <ol>
            <li>Review the prize, fee, eligibility and rules.</li>
            <li>Complete eligible activities and confirm your entry.</li>
            <li>Participation is recorded by the authoritative platform service.</li>
            <li>After the event ends, winners are selected and announced.</li>
            <li>Only an authenticated winner can begin the appropriate claim flow.</li>
          </ol>
        </section>
      </div>

      <details className={styles.important}>
        <summary>Important information</summary>
        <div className={styles.importantGrid}>
          <div><h3>Rules and entry</h3>{rules.length
            ? <ul>{rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
            : <p>Rules have not been published for this giveaway.</p>}</div>
          <div><h3>Claim and privacy</h3><p>Claim fields, deadlines and delivery depend on the verified prize type. Winner displays use masked IDs only; no private claim data is collected in this frontend.</p></div>
        </div>
      </details>

      <section id="winners" className={styles.winnerState} aria-labelledby="winner-state-title">
        <h2 id="winner-state-title">Winner and claim state</h2>
        {winnersPublished && isDemo ? (
          <p>Masked demo winner information is available in the event history. Claim access remains restricted to an authenticated winner through backend integration.</p>
        ) : winnersPublished && winnersStatus === 'loading' ? (
          <p role="status">Loading published winner records…</p>
        ) : winnersPublished && winnersStatus === 'unavailable' ? (
          <div role="alert">
            <p>Published winner information could not be loaded.</p>
            <button className={styles.retry} type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button>
          </div>
        ) : winnersPublished && liveWinners.length > 0 ? (
          <ul className={styles.winnerList}>
            {liveWinners.map((winner) => {
              const winningPrize = giveaway.prizes?.find((item) => String(item._id) === String(winner.prizeId))
              return <li key={winner._id || `${winner.prizeId}-${winner.selectedAt}`}>
                <strong>{winner.publicDisplayId || 'Winner announced'}</strong>
                <span>{winningPrize?.name || displayName}</span>
              </li>
            })}
          </ul>
        ) : winnersPublished ? (
          <p>No public winner details are available for this event.</p>
        ) : (
          <p>Winners are not finalized yet. No claim form is shown and no user is represented as a winner.</p>
        )}
      </section>
    </section>
  )
}

export default GiveawayDetailsPage
