import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BadgeCheck, Clock3, Gift, ShieldCheck, Users } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { giveaways, getGiveawayStatus } from '../data/giveaways.js'
import styles from './GiveawayDetailsPage.module.css'
import { accountApi, giveawayApi } from '../services/api.js'
import { useAuth } from '../context/AuthContext.jsx'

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
  const [participationState, setParticipationState] = useState('loading')
  const [participationMessage, setParticipationMessage] = useState('')
  const [participationRetry, setParticipationRetry] = useState(0)
  const submissionLock = useRef(false)
  const submissionKey = useRef(null)
  const confirmDialog = useRef(null)
  const { user, csrfToken, loading: authLoading } = useAuth()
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

  useEffect(() => {
    let active = true
    if (!liveGiveaway || authLoading) return () => { active = false }
    if (!user) {
      setParticipationState('signedOut')
      setParticipationMessage('')
      return () => { active = false }
    }

    setParticipationState('loading')
    setParticipationMessage('')
    accountApi.participationStatus(liveGiveaway._id)
      .then((data) => {
        if (!active) return
        if (data.status === 'NOT_PARTICIPATING') {
          setParticipationState('available')
        } else {
          setParticipationState('existing')
          setParticipationMessage(data.status === 'CONFIRMED'
            ? 'The backend reports an existing confirmed participation.'
            : `The backend reports an existing ${data.status || 'unconfirmed'} participation.`)
        }
      })
      .catch((error) => {
        if (!active) return
        if (error.status === 401) {
          setParticipationState('signedOut')
          setParticipationMessage('Sign in again to check your participation status.')
          return
        }
        setParticipationState('unavailable')
        setParticipationMessage(error.message || 'Your participation status could not be checked.')
      })

    return () => { active = false }
  }, [liveGiveaway, user, authLoading, participationRetry])

  async function submitParticipation() {
    if (submissionLock.current || !liveGiveaway || !csrfToken) return
    submissionLock.current = true
    setParticipationState('submitting')
    setParticipationMessage('')

    try {
      if (!submissionKey.current) {
        submissionKey.current = globalThis.crypto?.randomUUID?.()
        if (!submissionKey.current) {
          throw new Error('Secure request support is unavailable in this browser.')
        }
      }

      const data = await accountApi.participate(
        liveGiveaway._id,
        null,
        liveGiveaway.prizes?.[0]?._id,
        submissionKey.current,
        csrfToken,
      )
      if (data?.status !== 'CONFIRMED' || !data.participationId) {
        throw new Error('The backend did not confirm your participation.')
      }

      setParticipationState('confirmed')
      setParticipationMessage('The backend confirmed your participation. This does not represent a VELOOP wallet payment or deduction.')
    } catch (error) {
      if (error.status === 401) {
        setParticipationState('signedOut')
        setParticipationMessage('Your session expired. Sign in again before participating.')
      } else if (error.code === 'ALREADY_PARTICIPATING') {
        setParticipationState('existing')
        setParticipationMessage('The backend reports an existing participation for this giveaway.')
      } else if (error.code === 'WALLET_UNAVAILABLE') {
        setParticipationState('failed')
        setParticipationMessage('Participation is unavailable because no wallet integration is configured. No entry or deduction was recorded.')
      } else if (error.code === 'CSRF_INVALID') {
        setParticipationState('failed')
        setParticipationMessage('Your secure request state could not be verified. Reload the page and try again.')
      } else {
        setParticipationState('failed')
        setParticipationMessage(error.message || 'The backend could not confirm your participation.')
      }
    } finally {
      submissionLock.current = false
    }
  }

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
      : 'The backend marks this giveaway as active. Participation is accepted only during its configured dates and requires an authenticated account.',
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
          {staticGiveaway?.image
            ? <img src={staticGiveaway.image} alt={`${displayName} prize`} />
            : <div className={styles.imagePlaceholder} role="img" aria-label={`${displayName} prize image unavailable`}><Gift size={56} /></div>}
        </div>
        <div className={styles.content}>
          <p className={styles.eyebrow}>{status} / {isDemo ? giveaway.category : prizeType || 'GIVEAWAY'}</p>
          <h1 id="details-title">{displayName}</h1>
          <p className={styles.description}>{displayDescription} Review the prize, illustrative entry configuration, eligibility and rules before deciding whether to take part.</p>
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
            <span>Illustrative entry configuration</span>
            <strong>{entryAmount == null ? 'Not configured' : `${entryAmount.toLocaleString()} ${entryCurrency}`}</strong>
          </div>
          <div className={styles.actionPanel}>
            {isDemo ? (
              <>
                <button className={styles.join} type="button" disabled>Demo only — account unavailable</button>
                <p>No authentication, wallet deduction, participation record or successful entry is created.</p>
              </>
            ) : status !== 'ACTIVE' ? (
              <>
                <button className={styles.join} type="button" disabled>
                  {status === 'UPCOMING' ? 'Participation not open yet' : 'Participation closed'}
                </button>
                <p>{status === 'UPCOMING'
                  ? 'You can participate only after this giveaway becomes active and within its configured period.'
                  : 'This giveaway is not accepting participation.'}</p>
              </>
            ) : authLoading || participationState === 'loading' ? (
              <>
                <button className={styles.join} type="button" disabled>Checking participation status…</button>
                <p role="status">Confirming your account and existing participation before enabling the request.</p>
              </>
            ) : participationState === 'signedOut' ? (
              <>
                <Link className={styles.join} to="/login">Sign in to participate</Link>
                <p>Authentication is required. Participation is not recorded until the backend confirms it.</p>
              </>
            ) : participationState === 'existing' || participationState === 'confirmed' ? (
              <>
                <button className={styles.join} type="button" disabled>
                  {participationState === 'confirmed' ? 'Participation confirmed' : 'Already participating'}
                </button>
                <p role="status">{participationMessage}</p>
              </>
            ) : participationState === 'unavailable' ? (
              <>
                <button className={styles.join} type="button" disabled>Participation status unavailable</button>
                <p role="alert">{participationMessage}</p>
                <button className={styles.accountLink} type="button" onClick={() => setParticipationRetry((value) => value + 1)}>Retry status check</button>
              </>
            ) : (
              <>
                <button
                  className={styles.join}
                  type="button"
                  disabled={participationState === 'submitting' || !csrfToken}
                  onClick={() => confirmDialog.current?.showModal()}
                >
                  {participationState === 'submitting' ? 'Joining Giveaway…' : `Join Giveaway – ${entryAmount?.toLocaleString()} ${entryCurrency}`}
                </button>
                {participationMessage && <p role="alert">{participationMessage}</p>}
                {!participationMessage && <p>Configured entry amounts are illustrative. No VELOOP wallet or real currency deduction is provided by this project.</p>}
                {participationState !== 'submitting' && !csrfToken && <p role="alert">Your secure session is not ready. Reload the page to try again.</p>}
              </>
            )}
          </div>
        </div>
      </div>

      <dialog ref={confirmDialog} className="rounded-4 border-0 p-4 shadow" aria-labelledby="confirm-title">
        <h2 id="confirm-title" className="h4">Confirm Participation</h2>
        <p>{displayName}</p>
        <p>Entry fee: <strong>{entryAmount?.toLocaleString()} {entryCurrency}</strong></p>
        <p>By continuing, you confirm that you have reviewed the giveaway rules and terms.</p>
        <div className="d-flex gap-2 justify-content-end">
          <button type="button" className="btn btn-outline-secondary" onClick={() => confirmDialog.current.close()}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => { confirmDialog.current.close(); submitParticipation() }}>Confirm &amp; Join</button>
        </div>
      </dialog>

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
            <li>Review the prize, illustrative entry configuration, eligibility and rules.</li>
            <li>Submit a participation request while the giveaway is active and within its configured period.</li>
            <li>This standalone project does not process payments or simulate currency deductions; backend confirmation depends on configured services.</li>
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
                <strong>{winner.displayName || winner.publicDisplayId || 'Winner announced'}</strong>
                <span>{winner.prizeName || winningPrize?.name || displayName}</span>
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
