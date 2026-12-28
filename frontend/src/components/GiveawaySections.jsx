import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  ChevronDown,
  Clock3,
  Gift,
  History,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  WalletCards,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  giveaways,
  getGiveawayStatus,
  previousWinners,
} from '../data/giveaways.js'
import styles from './GiveawaySections.module.css'
import { giveawayApi } from '../services/api.js'

const filterValues = ['ALL', 'ACTIVE', 'UPCOMING', 'ENDED']
const demoAnnouncements = [
  'VE****72 won a reward in the previous event',
  'VE****19 received an Amazon voucher',
  'VE****64 won a sound & savings prize',
]

function useCurrentTime() {
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  return now
}

function getStatus(giveaway, now = Date.now()) {
  return giveaway.isLive ? giveaway.status : getGiveawayStatus(giveaway, now)
}

function getTarget(giveaway, status) {
  return status === 'UPCOMING' ? giveaway.startAt : giveaway.endAt
}

function getDuration(target) {
  const timestamp = Date.parse(target)
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - Date.now()) : null
}

function formatDuration(duration) {
  const days = Math.floor(duration / 86400000)
  const hours = Math.floor(duration / 3600000) % 24
  const minutes = Math.floor(duration / 60000) % 60
  const seconds = Math.floor(duration / 1000) % 60
  return `${days}d ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`
}

function Countdown({ giveaway, compact = false }) {
  const status = getStatus(giveaway)
  const target = getTarget(giveaway, status)
  const [remaining, setRemaining] = useState(() => getDuration(target))

  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining(getDuration(getTarget(giveaway, getStatus(giveaway))))
    }, 1000)
    return () => clearInterval(timer)
  }, [giveaway])

  if (status === 'ENDED' || status === 'ARCHIVED') {
    return <span className={styles.countdown}>Event ended</span>
  }
  if (remaining === null) return <span className={styles.countdown}>Timing unavailable</span>
  if (remaining === 0) return <span className={styles.countdown}>{giveaway.isLive ? 'Awaiting backend status' : 'Event ended'}</span>

  return (
    <span className={styles.countdown}>
      {compact ? formatDuration(remaining) : `${status === 'UPCOMING' ? 'Starts in ' : 'Ends in '}${formatDuration(remaining)}`}
    </span>
  )
}

function SectionHeading({ eyebrow, title, copy, id }) {
  return (
    <div className={styles.sectionHeading}>
      <p className={styles.eyebrow}>{eyebrow}</p>
      <h2 id={id}>{title}</h2>
      {copy && <p>{copy}</p>}
    </div>
  )
}

function moveTab(event, values, current, setValue) {
  const index = values.indexOf(current)
  let nextIndex

  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    nextIndex = (index + 1) % values.length
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    nextIndex = (index - 1 + values.length) % values.length
  } else if (event.key === 'Home') {
    nextIndex = 0
  } else if (event.key === 'End') {
    nextIndex = values.length - 1
  } else {
    return
  }

  event.preventDefault()
  const nextTab = event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[nextIndex]
  if (nextTab) nextTab.focus()
  setValue(values[nextIndex])
}

export function GiveawayStats() {
  const now = useCurrentTime()
  const active = giveaways.find((giveaway) => getGiveawayStatus(giveaway, now) === 'ACTIVE')
  const upcoming = giveaways.find((giveaway) => getGiveawayStatus(giveaway, now) === 'UPCOMING')
  const [live, setLive] = useState(null)
  useEffect(() => {
    let mounted = true
    giveawayApi.list()
      .then((data) => { if (mounted && Array.isArray(data?.items)) setLive(data.items) })
      .catch(() => {})
    return () => { mounted = false }
  }, [])

  if (live) {
    const open = live.filter((item) => item.status === 'ACTIVE')
    const next = [...open].sort((a, b) => Date.parse(a.endAt) - Date.parse(b.endAt))[0]
    const entries = live.reduce((sum, item) => sum + (item.participantCount || 0), 0)
    const rewards = live.filter((item) => item.winnersPublished)
      .flatMap((item) => item.prizes || []).reduce((sum, prize) => sum + (prize.winnerCount || 0), 0)
    return (
      <section className={styles.stats} aria-label="Giveaway statistics">
        <div className={styles.stat}><Gift size={18} /><strong>{open.length}</strong><span>Active giveaways</span></div>
        <div className={styles.stat}><Users size={18} /><strong>{entries.toLocaleString()}</strong><span>Confirmed entries</span></div>
        <div className={styles.stat}><Trophy size={18} /><strong>{rewards.toLocaleString()}</strong><span>Prizes in announced events</span></div>
        <div className={styles.stat}><Clock3 size={18} /><strong>{next ? <Countdown giveaway={{ ...next, isLive: true }} compact /> : 'No live event'}</strong><span>Next closing event</span></div>
      </section>
    )
  }
  const timedGiveaway = active || upcoming

  return (
    <section className={styles.stats} aria-label="Demo giveaway statistics">
      <div className={styles.stat}>
        <Gift size={18} />
        <strong>24</strong>
        <span>Demo giveaways hosted</span>
      </div>
      <div className={styles.stat}>
        <Users size={18} />
        <strong>8.5K+</strong>
        <span>Demo participants</span>
      </div>
      <div className={styles.stat}>
        <Trophy size={18} />
        <strong>1.2K+</strong>
        <span>Demo rewards shared</span>
      </div>
      <div className={styles.stat}>
        <Clock3 size={18} />
        <strong>{timedGiveaway ? <Countdown giveaway={timedGiveaway} compact /> : 'No live event'}</strong>
        <span>{active ? 'Active demo event ends in' : 'Next demo event starts in'}</span>
      </div>
    </section>
  )
}

function StatusTabs({ value, setValue }) {
  return (
    <div className={styles.filterBar} role="tablist" aria-label="Giveaway status filters">
      {filterValues.map((filter) => (
        <button
          key={filter}
          id={`filter-${filter.toLowerCase()}`}
          role="tab"
          aria-selected={value === filter}
          aria-controls="giveaway-card-list"
          tabIndex={value === filter ? 0 : -1}
          className={value === filter ? styles.filterActive : ''}
          onClick={() => setValue(filter)}
          onKeyDown={(event) => moveTab(event, filterValues, filter, setValue)}
          type="button"
        >
          {filter}
        </button>
      ))}
    </div>
  )
}

function PrizeAction({ giveaway, status, onNotify, noticeId }) {
  if (status === 'UPCOMING') {
    return (
      <>
        <button
          className={styles.detailsLink}
          type="button"
          onClick={() => onNotify(giveaway.id)}
          aria-describedby={noticeId === giveaway.id ? `${giveaway.id}-notice` : undefined}
        >
          <span><Bell size={16} /> Notify Me</span>
          <ArrowRight size={16} />
        </button>
        {noticeId === giveaway.id && (
          <p className={styles.actionNotice} id={`${giveaway.id}-notice`} role="status">
            Notifications are unavailable until backend integration. Nothing was subscribed.
          </p>
        )}
      </>
    )
  }

  if ((status === 'ENDED' || status === 'ARCHIVED') && giveaway.winnersPublished) {
    return (
      <Link className={styles.detailsLink} to={`/giveaways/${giveaway.id}#winners`}>
        <span><Trophy size={16} /> View winners</span>
        <ArrowRight size={16} />
      </Link>
    )
  }

  if (status === 'ENDED' || status === 'ARCHIVED') {
    return (
      <Link className={styles.detailsLink} to={`/giveaways/${giveaway.id}`}>
        <span><Clock3 size={16} /> View status</span>
        <ArrowRight size={16} />
      </Link>
    )
  }

  return (
    <Link className={styles.detailsLink} to={`/giveaways/${giveaway.id}`}>
      <span>Join Now{giveaway.fee == null ? '' : ` · ${giveaway.fee.toLocaleString()} ${giveaway.currency}`}</span>
      <ArrowRight size={16} />
    </Link>
  )
}

export function GiveawayListings() {
  const [filter, setFilter] = useState('ALL')
  const [noticeId, setNoticeId] = useState(null)
  const [apiState, setApiState] = useState({ status: 'loading', message: '' })
  const [liveGiveaways, setLiveGiveaways] = useState([])
  const [retry, setRetry] = useState(0)
  const now = useCurrentTime()

  useEffect(() => {
    let active = true
    setApiState({ status: 'loading', message: '' })
    giveawayApi.list()
      .then((data) => {
        if (!active) return
        if (!Array.isArray(data?.items)) throw new Error('Invalid giveaway list response.')
        setLiveGiveaways(data.items)
        setApiState({ status: 'connected', message: '' })
      })
      .catch((error) => {
        if (!active) return
        setApiState({
          status: 'unavailable',
          message: error.code === 'API_NOT_CONFIGURED'
            ? 'Backend URL is not configured. Showing clearly labelled demo examples.'
            : error.status === 503
            ? 'Live giveaway data is unavailable because the database is not connected.'
            : 'Live giveaway data could not be reached. Showing clearly labelled demo examples.',
        })
      })
    return () => { active = false }
  }, [retry])

  const source = useMemo(() => apiState.status === 'connected'
    ? liveGiveaways.map((event, index) => {
      const prize = event.prizes?.[0]
      return {
        id: event.slug,
        name: prize?.name || event.title,
        description: prize?.description || event.description,
        status: event.status,
        startAt: event.startAt,
        endAt: event.endAt,
        fee: prize?.entryAmount,
        currency: prize?.entryCurrency,
        image: giveaways.find((item) => item.id === event.slug)?.image || null,
        category: prize?.prizeType || 'Giveaway',
        participants: Number.isSafeInteger(event.participantCount) ? event.participantCount : null,
        winners: prize?.winnerCount,
        position: String(prize?.position || index + 1).padStart(2, '0'),
        winnersPublished: event.winnersPublished === true,
        isLive: true,
      }
    })
    : apiState.status === 'unavailable'
      ? giveaways.map((giveaway) => ({ ...giveaway, isLive: false }))
      : [], [apiState.status, liveGiveaways])

  const visible = source.filter((giveaway) => {
    const status = getStatus(giveaway, now)
    return filter === 'ALL' || status === filter
  })
  const description = apiState.status === 'connected'
    ? 'Giveaway details and entry requirements are served from backend records.'
    : apiState.status === 'unavailable'
      ? 'Demo examples are shown below; their fees, counts and outcomes are not live VELOOP data.'
      : 'Checking the backend for published giveaway records.'

  return (
    <section id="giveaways" className={`container ${styles.listings}`} aria-labelledby="listings-title">
      <SectionHeading
        eyebrow="THE REWARD SHELF"
        title="Find something worth entering."
        id="listings-title"
        copy={description}
      />
      <div className={styles.apiStatus} role="status" aria-live="polite" aria-busy={apiState.status === 'loading'}>
        <span className={apiState.status === 'connected' ? styles.apiOnline : styles.apiOffline} aria-hidden="true" />
        {apiState.status === 'loading' && 'Checking live giveaway availability…'}
        {apiState.status === 'connected' && (liveGiveaways.length ? 'Connected to live backend giveaway records.' : 'Backend connected. No giveaway records are published yet.')}
        {apiState.status === 'unavailable' && <>
          <span>{apiState.message}</span>
          <button type="button" className={styles.retryButton} onClick={() => setRetry((value) => value + 1)}>Retry</button>
        </>}
      </div>
      <StatusTabs value={filter} setValue={setFilter} />
      <div
        className={styles.cardGrid}
        id="giveaway-card-list"
        role="tabpanel"
        aria-labelledby={`filter-${filter.toLowerCase()}`}
        aria-live="polite"
      >
        {apiState.status === 'loading' && (
          <p className={styles.emptyState} role="status">Loading giveaway records…</p>
        )}
        {apiState.status === 'connected' && liveGiveaways.length === 0 && (
          <p className={styles.emptyState}>There are no published giveaways yet.</p>
        )}
        {apiState.status !== 'loading' && apiState.status !== 'connected' && visible.length === 0 && (
          <p className={styles.emptyState}>No demo giveaways match this status.</p>
        )}
        {apiState.status === 'connected' && liveGiveaways.length > 0 && visible.length === 0 && (
          <p className={styles.emptyState}>No live giveaways match this status.</p>
        )}
        {visible.map((giveaway) => {
          const status = getStatus(giveaway, now)
          return (
            <article className={styles.prizeCard} key={giveaway.id}>
              <div className={styles.cardImage}>
                <span className={`${styles.status} ${styles[status.toLowerCase()]}`}>{status}</span>
                {giveaway.image
                  ? <img src={giveaway.image} alt={`${giveaway.name} prize`} loading="lazy" />
                  : <div className={styles.imagePlaceholder} role="img" aria-label={`${giveaway.name} prize image unavailable`}><Gift size={42} /></div>}
              </div>
              <div className={styles.cardBody}>
                <div className={styles.position}>
                  PRIZE {giveaway.position} <span>{giveaway.category}</span>
                </div>
                <h3>{giveaway.name}</h3>
                <p>{giveaway.description}</p>
                <div className={styles.cardMeta}>
                  <span><Users size={15} /> {giveaway.isLive
                    ? giveaway.participants == null
                      ? 'Participant count unavailable'
                      : `${giveaway.participants.toLocaleString()} confirmed participants`
                    : `${giveaway.participants} demo entries`}</span>
                  <span><BadgeCheck size={15} /> {giveaway.winners == null ? 'Winner count unavailable' : `${giveaway.winners} configured winner${giveaway.winners === 1 ? '' : 's'}`}</span>
                  <span><Clock3 size={15} /> <Countdown giveaway={giveaway} compact /></span>
                </div>
                <div className={styles.fee}>
                  <span>Entry requirement</span>
                  <strong>{giveaway.fee == null ? 'Not configured' : `${giveaway.fee.toLocaleString()} ${giveaway.currency}`}</strong>
                </div>
                <PrizeAction
                  giveaway={giveaway}
                  status={status}
                  onNotify={setNoticeId}
                  noticeId={noticeId}
                />
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

export function HowToParticipate() {
  const steps = [
    ['01', 'Sign up or log in', 'Use your VELOOP account to get started.'],
    ['02', 'Complete activities', 'Take part in eligible rewards activities.'],
    ['03', 'Collect entries', 'Build your entry balance through approved actions.'],
    ['04', 'Review and participate', 'Check the fee and rules on the details page.'],
    ['05', 'Winner selection', 'Final winners are selected after the event ends.'],
  ]

  return (
    <section className={`container ${styles.how}`} aria-labelledby="how-title">
      <SectionHeading
        eyebrow="THE SIMPLE WAY"
        title="How to participate"
        id="how-title"
        copy="A clear path from discovery to a fair, reviewable reward outcome."
      />
      <div className={styles.steps}>
        {steps.map(([number, title, copy]) => (
          <div className={styles.step} key={number}>
            <span>{number}</span>
            <div>
              <h3>{title}</h3>
              <p>{copy}</p>
            </div>
          </div>
        ))}
      </div>
      <div className={styles.entryCallout}>
        <WalletCards size={24} />
        <div>
          <strong>Your demo entry balance</strong>
          <p>24 entries shown for interface demonstration only. No wallet is connected.</p>
        </div>
        <button type="button" disabled>Earn more entries</button>
      </div>
    </section>
  )
}

export function WinnersSection() {
  const [tab, setTab] = useState('current')
  const [slide, setSlide] = useState(0)
  const [paused, setPaused] = useState(false)
  const [apiState, setApiState] = useState('loading')
  const [liveGiveaways, setLiveGiveaways] = useState([])
  const [liveWinners, setLiveWinners] = useState([])
  const [retry, setRetry] = useState(0)
  const now = useCurrentTime()
  const winnerTabs = ['current', 'history']

  useEffect(() => {
    let active = true
    async function loadWinners() {
      let backendReached = false
      setLiveGiveaways([])
      setLiveWinners([])
      try {
        const data = await giveawayApi.list()
        backendReached = true
        if (!Array.isArray(data?.items)) throw new Error('Invalid giveaway list response.')
        if (!active) return
        setLiveGiveaways(data.items)

        const published = data.items.filter((event) => event.winnersPublished === true)
        const winnerGroups = await Promise.all(published.map(async (event) => {
          try {
            const result = await giveawayApi.winners(event.slug)
            if (!Array.isArray(result?.items)) throw new Error('Invalid winners response.')
            return { event, winners: result.items }
          } catch (error) {
            if (error.code === 'WINNERS_NOT_FINALIZED') return { event, winners: [] }
            throw error
          }
        }))
        if (!active) return
        const entries = winnerGroups.flatMap(({ event, winners }) => winners.map((winner) => {
          const prize = event.prizes?.find((item) => String(item._id) === String(winner.prizeId))
          return {
            id: winner._id || `${event.slug}-${winner.prizeId}-${winner.selectedAt}`,
            displayId: winner.publicDisplayId,
            prize: prize?.name || event.title,
            giveaway: event.title,
            category: prize?.prizeType || 'Reward',
            date: winner.selectedAt
              ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(winner.selectedAt))
              : 'Date unavailable',
            status: winner.status || 'PUBLISHED',
          }
        }))
        setLiveWinners(entries)
        setApiState('connected')
      } catch {
        if (active) setApiState(backendReached ? 'error' : 'unavailable')
      }
    }

    setApiState('loading')
    loadWinners()
    return () => { active = false }
  }, [retry])

  const demoMode = apiState === 'unavailable'
  const announcements = useMemo(() => demoMode
    ? demoAnnouncements
    : liveWinners.map((winner) => `${winner.displayId || 'A winner'} was announced for ${winner.prize}`),
  [demoMode, liveWinners])
  const activeGiveaway = apiState === 'connected'
    ? liveGiveaways.find((giveaway) => giveaway.status === 'ACTIVE')
    : demoMode
      ? giveaways.find((giveaway) => getGiveawayStatus(giveaway, now) === 'ACTIVE')
      : null
  const history = demoMode ? previousWinners : liveWinners

  useEffect(() => {
    setSlide(0)
  }, [apiState, liveWinners.length])

  useEffect(() => {
    if (paused || announcements.length < 2) return undefined
    const timer = setInterval(() => {
      setSlide((value) => (value + 1) % announcements.length)
    }, 4200)
    return () => clearInterval(timer)
  }, [paused, announcements])

  return (
    <section id="winners" className={`container ${styles.winners}`} aria-labelledby="winners-title">
      <SectionHeading
        eyebrow="OUTCOMES, NOT PROMISES"
        title="Winners & history"
        id="winners-title"
        copy={demoMode
          ? 'The examples below are fictional and clearly marked as demo content.'
          : 'Current winners appear only after an event has ended and selection is finalized by the backend.'}
      />
      <div className={styles.winnerApiStatus} role="status" aria-live="polite">
        {apiState === 'loading' && 'Checking published winner records…'}
        {apiState === 'error' && <>
          <span>Winner data is temporarily unavailable.</span>
          <button type="button" className={styles.retryButton} onClick={() => setRetry((value) => value + 1)}>Retry</button>
        </>}
        {demoMode && <>
          <span>Backend unavailable — showing demo announcements only.</span>
          <button type="button" className={styles.retryButton} onClick={() => setRetry((value) => value + 1)}>Retry</button>
        </>}
        {apiState === 'connected' && liveWinners.length === 0 && 'No published winner announcements are available yet.'}
      </div>
      {announcements.length > 0 && (
        <div
          className={styles.announcement}
          tabIndex="0"
          role="region"
          aria-label={demoMode ? 'Demo winner announcements' : 'Published winner announcements'}
          aria-live="polite"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          <Sparkles size={18} />
          <span key={slide}>{announcements[slide % announcements.length]}</span>
          {announcements.length > 1 && <small>{paused ? 'Paused' : demoMode ? 'Auto-updating demo' : 'Auto-updating'}</small>}
        </div>
      )}
      <div className={styles.tabs} role="tablist" aria-label="Winner history tabs">
        <button
          id="winners-current-tab"
          role="tab"
          aria-selected={tab === 'current'}
          aria-controls="winners-current-panel"
          tabIndex={tab === 'current' ? 0 : -1}
          className={tab === 'current' ? styles.tabActive : ''}
          onClick={() => setTab('current')}
          onKeyDown={(event) => moveTab(event, winnerTabs, 'current', setTab)}
          type="button"
        >
          Current giveaway
        </button>
        <button
          id="winners-history-tab"
          role="tab"
          aria-selected={tab === 'history'}
          aria-controls="winners-history-panel"
          tabIndex={tab === 'history' ? 0 : -1}
          className={tab === 'history' ? styles.tabActive : ''}
          onClick={() => setTab('history')}
          onKeyDown={(event) => moveTab(event, winnerTabs, 'history', setTab)}
          type="button"
        >
          Previous winners
        </button>
      </div>
      <div
        id="winners-current-panel"
        className={styles.emptyWinners}
        role="tabpanel"
        aria-labelledby="winners-current-tab"
        hidden={tab !== 'current'}
        style={tab !== 'current' ? { display: 'none' } : undefined}
      >
        {apiState === 'loading' ? <p role="status">Loading winner data…</p> : apiState === 'error' ? (
          <p role="alert">Live winner status could not be loaded. Use Retry to try again.</p>
        ) : liveWinners.length > 0 && !activeGiveaway ? <>
          <Trophy size={30} />
          <h3>Published winners</h3>
          <p>{liveWinners.length} winner record{liveWinners.length === 1 ? '' : 's'} have been published by the backend.</p>
        </> : <>
          <Trophy size={30} />
          <h3>{activeGiveaway ? 'Winners are not finalized yet' : 'No live giveaway right now'}</h3>
          <p>
            {activeGiveaway
              ? `${demoMode ? activeGiveaway.name : activeGiveaway.title} is still live. Winners will appear only after finalization.`
              : 'There is no active giveaway. Review the listings and previous winner history.'}
          </p>
        </>}
      </div>
      <div
        id="winners-history-panel"
        className={styles.history}
        role="tabpanel"
        aria-labelledby="winners-history-tab"
        hidden={tab !== 'history'}
        style={tab !== 'history' ? { display: 'none' } : undefined}
      >
        {apiState === 'loading' ? <p role="status">Loading previous winners…</p> : apiState === 'error' ? (
          <p role="alert">Live winner history could not be loaded.</p>
        ) : history.length === 0 ? (
          <div className={styles.emptyWinners}><History size={30} /><h3>No previous winners yet</h3><p>Completed giveaway history will appear here when available.</p></div>
        ) : history.map((winner) => (
          <div className={styles.historyRow} key={winner.id}>
            <History size={19} />
            <div>
              <strong>{winner.displayId || (demoMode ? winner.id : 'Winner announced')}</strong>
              <span>{winner.prize} · {winner.giveaway}</span>
              <small>{winner.category} · {winner.status}</small>
            </div>
            <time>{winner.date}</time>
          </div>
        ))}
      </div>
    </section>
  )
}

export function TrustAndFaq() {
  const [open, setOpen] = useState(null)
  const questions = [
    ['How do I participate?', 'Review the prize and exact fee on its details page. Real participation requires the future VELOOP account and backend flow; this demo does not connect an account.'],
    ['How are winners selected and announced?', 'The assignment requires an authoritative service to select winners after an event ends. This frontend does not select or finalize winners.'],
    ['What happens if I win?', 'A verified winner would receive the appropriate claim flow for the prize type. No claim form or winner identity is simulated in this demo.'],
    ['Can I join multiple giveaways?', 'The demo displays multiple independently configured events. Eligibility, re-entry and participation limits remain configurable until VELOOP confirms the final policy.'],
    ['What happens after an event ends?', 'The event moves into history. Published winner information may be shown only after the backend finalizes and supplies it.'],
    ['Are these statistics and winners real?', 'No. Values marked demo, including participants, balances and winner examples, are fictional presentation data.'],
  ]

  return (
    <>
      <section className={`container ${styles.trust}`} aria-labelledby="trust-title">
        <div>
          <SectionHeading
            eyebrow="BUILT FOR CONFIDENCE"
            title="A reward experience with the details in view."
            id="trust-title"
            copy="Clear requirements, visible statuses and masked winner history help people understand what they are choosing."
          />
        </div>
        <div className={styles.trustGrid}>
          <div><ShieldCheck size={22} /><h3>Transparent by design</h3><p>Fees, currencies and event states are shown before any action.</p></div>
          <div><BadgeCheck size={22} /><h3>Responsible participation</h3><p>We avoid unsupported guarantees and keep outcomes honest.</p></div>
          <div><Bell size={22} /><h3>Useful updates</h3><p>Event announcements can be connected to trusted platform data later.</p></div>
        </div>
      </section>
      <section id="faq-title" className={`container ${styles.faq}`} aria-labelledby="faq-heading">
        <SectionHeading eyebrow="NEED TO KNOW" title="Frequently asked" id="faq-heading" />
        <div>
          {questions.map(([question, answer], index) => (
            <div className={styles.faqItem} key={question}>
              <button
                type="button"
                aria-expanded={open === index}
                aria-controls={`faq-answer-${index}`}
                onClick={() => setOpen(open === index ? null : index)}
              >
                <span>{question}</span>
                <ChevronDown size={18} />
              </button>
              <p id={`faq-answer-${index}`} hidden={open !== index}>{answer}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
