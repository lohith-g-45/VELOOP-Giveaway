import { Award, Gift, History, WalletCards } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { accountApi } from '../services/api.js'
import styles from './DashboardPage.module.css'

const HISTORY_PAGE_SIZE = 10

function EmptyPanel({ icon: Icon, title, copy, action, to }) {
  return (
    <div className={styles.emptyPanel}>
      <Icon size={22} aria-hidden="true" />
      <div>
        <h3>{title}</h3>
        <p>{copy}</p>
      </div>
      {to && <Link className={styles.secondaryAction} to={to}>{action}</Link>}
    </div>
  )
}

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function getWinnerLabel(status) {
  if (status === 'PUBLISHED') return 'You are a published winner'
  if (status === 'NO_PUBLISHED_RECORD') return 'No published winner record for you'
  if (status === 'NOT_PUBLISHED') return 'Winners not published'
  return 'Winner status unavailable'
}

export default function DashboardPage() {
  const { user, loading, logout } = useAuth()
  const [history, setHistory] = useState([])
  const [historyPage, setHistoryPage] = useState(1)
  const [historyPagination, setHistoryPagination] = useState(null)
  const [historyStatus, setHistoryStatus] = useState('loading')
  const [historyError, setHistoryError] = useState('')
  const [historyRetry, setHistoryRetry] = useState(0)

  useEffect(() => {
    if (!user) return undefined

    let active = true
    setHistoryStatus('loading')
    setHistoryError('')
    accountApi.participationHistory(null, { page: historyPage, limit: HISTORY_PAGE_SIZE })
      .then((data) => {
        if (!Array.isArray(data?.items) || !data.pagination) {
          throw new Error('Participation history returned an invalid response.')
        }
        if (!active) return
        setHistory(data.items)
        setHistoryPagination(data.pagination)
        setHistoryStatus('loaded')
      })
      .catch((error) => {
        if (!active) return
        setHistoryError(error.status === 401
          ? 'Your session has expired. Sign in again to view your history.'
          : error.message || 'Participation history could not be loaded.')
        setHistoryStatus('error')
      })

    return () => { active = false }
  }, [user, historyPage, historyRetry])

  if (loading) {
    return <section className={`container ${styles.page}`}><p role="status">Checking your session…</p></section>
  }
  if (!user) return <Navigate to="/login" replace />

  return (
    <section className={`container ${styles.page}`}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>INDEPENDENT USER AREA</p>
          <h1>Your dashboard</h1>
        </div>
        <span className={styles.pendingBadge}>{user.emailVerified ? 'Account verified' : 'Email verification pending'}</span>
      </header>

      <div className={styles.profile}>
        <div className={styles.avatar} aria-hidden="true">{user.name?.charAt(0)?.toUpperCase() || 'U'}</div>
        <div>
          <h2>Account profile</h2>
          <p>{user.name} · {user.email}</p>
        </div>
        <button className={styles.profileAction} type="button" onClick={() => logout().catch(() => {})}>Log out</button>
      </div>

      <div className={styles.summaryGrid}>
        <section>
          <WalletCards size={20} />
          <span>Application credits</span>
          <strong>Not connected</strong>
          <p>This is not a VELOOP balance. No credits or currency are represented.</p>
        </section>
        <section>
          <Gift size={20} />
          <span>Participation records</span>
          <strong>{historyStatus === 'loaded' ? historyPagination?.total ?? 0 : historyStatus === 'loading' ? 'Loading…' : 'Unavailable'}</strong>
          <p>One record represents a participation, not a count of entries or a payment.</p>
        </section>
        <section>
          <Award size={20} />
          <span>Winner information</span>
          <strong>Per giveaway</strong>
          <p>Only published winner status returned by the backend is shown in your history.</p>
        </section>
      </div>

      <div className={styles.contentGrid}>
        <section className={styles.panel}>
          <header><h2>Participation history</h2><Gift size={18} /></header>
          {historyStatus === 'loading' ? (
            <p className={styles.historyMessage} role="status">Loading your participation history…</p>
          ) : historyStatus === 'error' ? (
            <div className={styles.historyMessage} role="alert">
              <p>{historyError}</p>
              <button className={styles.secondaryAction} type="button" onClick={() => setHistoryRetry((value) => value + 1)}>Retry</button>
            </div>
          ) : history.length === 0 ? (
            <EmptyPanel
              icon={History}
              title="No participation records"
              copy="When the backend confirms a participation, it will appear here. No entries are fabricated."
              action="Explore giveaways"
              to="/"
            />
          ) : (
            <>
              <ul className={styles.historyList}>
                {history.map((item) => (
                  <li className={styles.historyItem} key={item.id}>
                    <div className={styles.historyItemHeader}>
                      <div>
                        <h3>{item.giveaway?.title || 'Giveaway details unavailable'}</h3>
                        <p>{item.prize?.name || 'Prize details unavailable'}</p>
                      </div>
                      {item.giveaway?.slug && (
                        <Link className={styles.historyLink} to={`/giveaways/${encodeURIComponent(item.giveaway.slug)}`}>View giveaway</Link>
                      )}
                    </div>
                    <dl className={styles.historyDetails}>
                      <div><dt>Participation</dt><dd>{item.status || 'Status unavailable'}</dd></div>
                      <div><dt>Giveaway status</dt><dd>{item.giveaway?.status || 'Unavailable'}</dd></div>
                      <div><dt>Joined</dt><dd>{formatDate(item.joinedAt)}</dd></div>
                      <div><dt>Winner</dt><dd>{getWinnerLabel(item.winnerStatus)}</dd></div>
                      {item.winnerStatus === 'PUBLISHED' && item.giveaway?.slug && (
                        <div><dt>Prize claim</dt><dd><Link to={`/giveaways/${encodeURIComponent(item.giveaway.slug)}/claim`}>Open claim page</Link></dd></div>
                      )}
                      {item.entryRequirement && (
                        <div>
                          <dt>Configured entry amount</dt>
                          <dd>{item.entryRequirement.amount} {item.entryRequirement.currency} — illustrative only</dd>
                        </div>
                      )}
                    </dl>
                  </li>
                ))}
              </ul>
              <nav className={styles.historyPager} aria-label="Participation history pages">
                <button
                  className={styles.secondaryAction}
                  type="button"
                  disabled={historyPage <= 1}
                  onClick={() => setHistoryPage((page) => page - 1)}
                >Previous</button>
                <span>Page {historyPagination?.page ?? historyPage} of {historyPagination?.totalPages ?? 1}</span>
                <button
                  className={styles.secondaryAction}
                  type="button"
                  disabled={historyPage >= (historyPagination?.totalPages ?? 1)}
                  onClick={() => setHistoryPage((page) => page + 1)}
                >Next</button>
              </nav>
            </>
          )}
        </section>
        <section className={styles.panel}>
          <header><h2>Winner and claim history</h2><Award size={18} /></header>
          <EmptyPanel
            icon={Award}
            title="Claim details open from a published winner record"
            copy="Published winner status is shown with each participation. Open the claim page only when this account is verified as the winner."
          />
        </section>
      </div>
    </section>
  )
}
