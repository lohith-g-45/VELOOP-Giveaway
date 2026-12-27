import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Award, LayoutDashboard, ListFilter, LogOut, Plus, Search, Settings, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { adminClaimApi, adminGiveawayApi } from '../services/api.js'
import styles from './AdminDashboardPage.module.css'

const emptyPrize = () => ({
  name: '',
  prizeType: 'PHYSICAL',
  entryCurrency: 'VEs',
  entryAmount: 0,
  winnerCount: 1,
})

function toDateTimeLocal(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 16)
}

function permittedStatusOptions(status) {
  const options = {
    DRAFT: ['DRAFT', 'UPCOMING', 'ARCHIVED'],
    UPCOMING: ['UPCOMING', 'DRAFT', 'ACTIVE', 'ARCHIVED'],
    ACTIVE: ['ACTIVE', 'ENDED', 'ARCHIVED'],
    ENDED: ['ENDED', 'ARCHIVED'],
    ARCHIVED: ['ARCHIVED'],
  }
  return options[status] || ['DRAFT']
}

function GiveawayForm({ initial, onSaved, csrfToken, saving, setSaving, setMessage }) {
  const [form, setForm] = useState(() => initial ? {
    title: initial.title || '',
    slug: initial.slug || '',
    description: initial.description || '',
    startAt: toDateTimeLocal(initial.startAt),
    endAt: toDateTimeLocal(initial.endAt),
    status: initial.status || 'DRAFT',
    prizes: (initial.prizes || []).map((prize) => ({
      _id: prize._id,
      name: prize.name || '',
      description: prize.description,
      prizeType: prize.prizeType || 'PHYSICAL',
      entryCurrency: prize.entryCurrency || 'VEs',
      entryAmount: prize.entryAmount ?? 0,
      winnerCount: prize.winnerCount ?? 1,
      position: prize.position,
      publicReference: prize.publicReference,
    })),
  } : {
    title: '',
    slug: '',
    description: '',
    startAt: '',
    endAt: '',
    status: 'DRAFT',
    prizes: [emptyPrize()],
  })
  const [errors, setErrors] = useState({})
  const submissionLocked = useRef(false)

  useEffect(() => setErrors({}), [initial])

  function updateField(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  function updatePrize(index, field, value) {
    setForm((current) => ({
      ...current,
      prizes: current.prizes.map((prize, prizeIndex) => prizeIndex === index ? { ...prize, [field]: value } : prize),
    }))
  }

  function validate() {
    const nextErrors = {}
    if (!form.title.trim()) nextErrors.title = 'Giveaway title is required.'
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim())) nextErrors.slug = 'Use lowercase letters, numbers, and hyphens.'
    if (!form.description.trim()) nextErrors.description = 'Description is required.'
    if (!form.startAt) nextErrors.startAt = 'Start date and time are required.'
    if (!form.endAt) nextErrors.endAt = 'End date and time are required.'
    if (form.startAt && form.endAt && new Date(form.endAt) <= new Date(form.startAt)) nextErrors.endAt = 'End date must be after the start date.'
    if (!form.prizes.length) nextErrors.prizes = 'At least one prize is required.'
    form.prizes.forEach((prize, index) => {
      if (!prize.name.trim()) nextErrors[`prize-${index}-name`] = 'Prize name is required.'
      if (!['PHYSICAL', 'GIFT_CARD', 'DIGITAL'].includes(prize.prizeType)) nextErrors[`prize-${index}-type`] = 'Prize type is invalid.'
      if (!['VEs', 'SVEs', 'Tokens'].includes(prize.entryCurrency)) nextErrors[`prize-${index}-currency`] = 'Entry currency is invalid.'
      if (!Number.isFinite(Number(prize.entryAmount)) || Number(prize.entryAmount) < 0) nextErrors[`prize-${index}-amount`] = 'Entry amount must be nonnegative.'
      if (!Number.isInteger(Number(prize.winnerCount)) || Number(prize.winnerCount) < 1 || Number(prize.winnerCount) > 1000) nextErrors[`prize-${index}-winners`] = 'Winner count must be from 1 to 1000.'
    })
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  async function submit(event) {
    event.preventDefault()
    if (submissionLocked.current) return
    setMessage(null)
    if (!validate()) return
    const payload = {
      title: form.title.trim(),
      slug: form.slug.trim().toLowerCase(),
      description: form.description.trim(),
      startAt: new Date(form.startAt).toISOString(),
      endAt: new Date(form.endAt).toISOString(),
      prizes: form.prizes.map((prize) => ({
        ...(prize._id ? { _id: prize._id } : {}),
        name: prize.name.trim(),
        ...(prize.description !== undefined ? { description: prize.description } : {}),
        prizeType: prize.prizeType,
        entryCurrency: prize.entryCurrency,
        entryAmount: Number(prize.entryAmount),
        winnerCount: Number(prize.winnerCount),
        ...(prize.position !== undefined ? { position: prize.position } : {}),
        ...(prize.publicReference !== undefined ? { publicReference: prize.publicReference } : {}),
      })),
    }
    if (initial) payload.status = form.status
    submissionLocked.current = true
    setSaving(true)
    try {
      const saved = initial
        ? await adminGiveawayApi.update(initial._id, payload, csrfToken)
        : await adminGiveawayApi.create(payload, csrfToken)
      setMessage({ type: 'success', text: initial ? 'Giveaway updated successfully.' : 'Giveaway created successfully.' })
      onSaved(saved, Boolean(initial))
    } catch (error) {
      setMessage({ type: 'error', text: error.message || 'The giveaway could not be saved.' })
    } finally {
      submissionLocked.current = false
      setSaving(false)
    }
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <fieldset className={styles.fieldset}>
        <legend>Basic information</legend>
        <div className={styles.fieldGrid}>
          <label>Giveaway title<input name="title" value={form.title} onChange={updateField} aria-invalid={Boolean(errors.title)} /></label>
          {errors.title && <p className={styles.fieldError}>{errors.title}</p>}
          <label>Unique slug<input name="slug" value={form.slug} onChange={updateField} aria-invalid={Boolean(errors.slug)} /></label>
          {errors.slug && <p className={styles.fieldError}>{errors.slug}</p>}
          <label className={styles.fullField}>Description<textarea name="description" rows={4} value={form.description} onChange={updateField} aria-invalid={Boolean(errors.description)} /></label>
          {errors.description && <p className={styles.fieldError}>{errors.description}</p>}
          <label>Start date and time<input type="datetime-local" name="startAt" value={form.startAt} onChange={updateField} aria-invalid={Boolean(errors.startAt)} /></label>
          {errors.startAt && <p className={styles.fieldError}>{errors.startAt}</p>}
          <label>End date and time<input type="datetime-local" name="endAt" value={form.endAt} onChange={updateField} aria-invalid={Boolean(errors.endAt)} /></label>
          {errors.endAt && <p className={styles.fieldError}>{errors.endAt}</p>}
          {initial && (
            <label>Status<select name="status" value={form.status} onChange={updateField}>
              {permittedStatusOptions(initial.status).map((status) => <option key={status} value={status}>{status}</option>)}
            </select></label>
          )}
        </div>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>Prize configuration</legend>
        {errors.prizes && <p className={styles.fieldError}>{errors.prizes}</p>}
        <div className={styles.prizes}>
          {form.prizes.map((prize, index) => (
            <section className={styles.prizeCard} key={index}>
              <div className={styles.prizeHeader}>
                <h3>Prize {index + 1}</h3>
                {form.prizes.length > 1 && (
                  <button type="button" className={styles.removeButton} onClick={() => setForm((current) => ({ ...current, prizes: current.prizes.filter((_, prizeIndex) => prizeIndex !== index) }))}>Remove</button>
                )}
              </div>
              <div className={styles.prizeGrid}>
                <label>Prize name<input value={prize.name} onChange={(event) => updatePrize(index, 'name', event.target.value)} /></label>
                {errors[`prize-${index}-name`] && <p className={styles.fieldError}>{errors[`prize-${index}-name`]}</p>}
                <label>Prize type<select value={prize.prizeType} onChange={(event) => updatePrize(index, 'prizeType', event.target.value)}><option>PHYSICAL</option><option>GIFT_CARD</option><option>DIGITAL</option></select></label>
                <label>Entry currency<select value={prize.entryCurrency} onChange={(event) => updatePrize(index, 'entryCurrency', event.target.value)}><option>VEs</option><option>SVEs</option><option>Tokens</option></select></label>
                <label>Entry amount<input type="number" min="0" step="1" value={prize.entryAmount} onChange={(event) => updatePrize(index, 'entryAmount', event.target.value)} /></label>
                {errors[`prize-${index}-amount`] && <p className={styles.fieldError}>{errors[`prize-${index}-amount`]}</p>}
                <label>Winner count<input type="number" min="1" max="1000" value={prize.winnerCount} onChange={(event) => updatePrize(index, 'winnerCount', event.target.value)} /></label>
                {errors[`prize-${index}-winners`] && <p className={styles.fieldError}>{errors[`prize-${index}-winners`]}</p>}
              </div>
            </section>
          ))}
        </div>
        <button type="button" className={styles.secondaryAction} onClick={() => setForm((current) => ({ ...current, prizes: [...current.prizes, emptyPrize()] }))}>Add prize</button>
      </fieldset>
      <button type="submit" className={styles.primaryAction} disabled={saving}>{saving ? 'Saving…' : initial ? 'Save changes' : 'Create giveaway'}</button>
    </form>
  )
}

export default function AdminDashboardPage() {
  const { user, csrfToken, loading, authError, logout } = useAuth()
  const navigate = useNavigate()
  const [section, setSection] = useState('overview')
  const [editing, setEditing] = useState(null)
  const [items, setItems] = useState([])
  const [statistics, setStatistics] = useState({ total: 0, draft: 0, upcoming: 0, active: 0, ended: 0, archived: 0 })
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 })
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState(null)
  const [message, setMessage] = useState(null)
  const [saving, setSaving] = useState(false)
  const [editLoading, setEditLoading] = useState(false)
  const [winnerGiveawayId, setWinnerGiveawayId] = useState('')
  const [winnerRecords, setWinnerRecords] = useState([])
  const [winnerDraft, setWinnerDraft] = useState({ userId: '', prizeId: '', publicDisplayId: '', selectionMethod: 'Manual administrator selection', claimDeadlineAt: '' })
  const [winnerLoading, setWinnerLoading] = useState(false)
  const [claims, setClaims] = useState([])
  const [claimLoading, setClaimLoading] = useState(false)
  const [selectedClaim, setSelectedClaim] = useState(null)

  async function loadList(options = {}) {
    setListLoading(true)
    setListError(null)
    try {
      const data = await adminGiveawayApi.list({
        page: options.page ?? pagination.page,
        limit: pagination.limit,
        search: options.search ?? search,
        status: options.status ?? status,
      }, csrfToken)
      setItems(data.items)
      setPagination(data.pagination)
      setStatistics(data.statistics)
    } catch (error) {
      if (error.status === 401) {
        navigate('/login')
        return
      }
      if (error.status === 403) {
        setListError('Administrator access is required.')
        return
      }
      setListError(error.status === 0 ? 'The backend is unavailable. Check your connection and try again.' : error.message)
    } finally {
      setListLoading(false)
    }
  }

  useEffect(() => {
    if (user?.roles?.includes('ADMIN')) loadList({ page: 1 })
  }, [user?.roles?.includes('ADMIN')])

  const summaryCards = useMemo(() => [
    ['Total giveaways', statistics.total],
    ['Draft giveaways', statistics.draft],
    ['Upcoming giveaways', statistics.upcoming],
    ['Active giveaways', statistics.active],
    ['Ended giveaways', statistics.ended],
  ], [statistics])

  if (loading) return <section className={`container ${styles.page}`}><p role="status">Checking your session…</p></section>
  if (authError) return <section className={`container ${styles.page}`}><h1>Session unavailable</h1><p role="alert">The backend could not verify your session. Please try again.</p><button className={styles.secondaryAction} type="button" onClick={() => window.location.reload()}>Retry</button></section>
  if (!user) return <Navigate to="/login" replace />
  if (!user.roles?.includes('ADMIN')) return <section className={`container ${styles.page}`}><h1>Unauthorized</h1><p role="alert">Administrator access is required.</p></section>

  async function onSaved(saved, wasEdit) {
    await loadList({ page: 1 })
    setEditing(wasEdit ? null : saved)
    setSection(wasEdit ? 'giveaways' : 'edit')
  }

  async function loadWinnerRecords(giveawayId) {
    setWinnerLoading(true)
    setMessage(null)
    try {
      const data = await adminGiveawayApi.winners(giveawayId, csrfToken)
      setWinnerRecords(data.items || [])
      setMessage({ type: 'success', text: `Winner records loaded: ${data.publicationStatus}.` })
    } catch (error) {
      setWinnerRecords([])
      setMessage({ type: 'error', text: error.message || 'Winner records could not be loaded.' })
    } finally {
      setWinnerLoading(false)
    }
  }

  async function addDraftWinner(event) {
    event.preventDefault()
    if (!winnerGiveawayId || !winnerDraft.userId.trim() || !winnerDraft.prizeId) return
    setSaving(true)
    setMessage(null)
    try {
      await adminGiveawayApi.createWinners(winnerGiveawayId, {
        selectionMethod: winnerDraft.selectionMethod,
        selectionRunReference: 'MANUAL-ADMIN',
        ...(winnerDraft.claimDeadlineAt ? { claimDeadlineAt: new Date(winnerDraft.claimDeadlineAt).toISOString() } : {}),
        winners: [{
          userId: winnerDraft.userId.trim(),
          prizeId: winnerDraft.prizeId,
          ...(winnerDraft.publicDisplayId.trim() ? { publicDisplayId: winnerDraft.publicDisplayId.trim() } : {}),
        }],
      }, csrfToken)
      setWinnerDraft((current) => ({ ...current, userId: '', publicDisplayId: '' }))
      await loadWinnerRecords(winnerGiveawayId)
      setMessage({ type: 'success', text: 'Winner draft created. It remains private until publication.' })
    } catch (error) {
      setMessage({ type: 'error', text: error.message || 'The winner draft could not be created.' })
    } finally {
      setSaving(false)
    }
  }

  async function publishSelectedWinners() {
    if (!winnerGiveawayId) return
    setSaving(true)
    setMessage(null)
    try {
      await adminGiveawayApi.publishWinners(winnerGiveawayId, csrfToken)
      await loadWinnerRecords(winnerGiveawayId)
      setMessage({ type: 'success', text: 'Winner publication completed.' })
    } catch (error) {
      setMessage({ type: 'error', text: error.message || 'Winners could not be published.' })
    } finally {
      setSaving(false)
    }
  }

  async function loadClaims(status = '') {
    setClaimLoading(true)
    setMessage(null)
    try {
      const data = await adminClaimApi.list({ page: 1, limit: 100, status }, csrfToken)
      setClaims(data.items || [])
    } catch (error) {
      setClaims([])
      setMessage({ type: 'error', text: error.message || 'Claims could not be loaded.' })
    } finally {
      setClaimLoading(false)
    }
  }

  async function reviewClaim(claimId) {
    setMessage(null)
    try {
      setSelectedClaim(await adminClaimApi.details(claimId, csrfToken))
    } catch (error) {
      setSelectedClaim(null)
      setMessage({ type: 'error', text: error.message || 'Claim details could not be loaded.' })
    }
  }

  async function updateClaimStatus(claimId, nextStatus) {
    setSaving(true)
    setMessage(null)
    try {
      await adminClaimApi.updateStatus(claimId, nextStatus, csrfToken)
      await loadClaims()
      setSelectedClaim(null)
      setMessage({ type: 'success', text: `Claim status updated to ${nextStatus}.` })
    } catch (error) {
      setMessage({ type: 'error', text: error.message || 'Claim status could not be updated.' })
    } finally {
      setSaving(false)
    }
  }

  async function editGiveaway(giveaway) {
    setMessage(null)
    setEditLoading(true)
    setSection('edit')
    try {
      const details = await adminGiveawayApi.details(giveaway._id, csrfToken)
      setEditing(details)
    } catch (error) {
      setEditing(giveaway)
      setMessage({ type: 'error', text: error.status === 404 ? 'Giveaway was not found.' : error.message || 'The giveaway could not be loaded.' })
    } finally {
      setEditLoading(false)
    }
  }

  return (
    <section className={styles.layout}>
      <aside className={styles.sidebar} aria-label="Admin navigation">
        <p className={styles.brandLabel}>ADMIN CONSOLE</p>
        <nav>
          <button type="button" className={section === 'overview' ? styles.activeNav : ''} onClick={() => setSection('overview')}><LayoutDashboard size={18} />Overview</button>
          <button type="button" className={section === 'giveaways' ? styles.activeNav : ''} onClick={() => setSection('giveaways')}><ListFilter size={18} />All giveaways</button>
          <button type="button" className={section === 'create' ? styles.activeNav : ''} onClick={() => { setEditing(null); setSection('create') }}><Plus size={18} />Create giveaway</button>
          <button type="button" className={section === 'winners' ? styles.activeNav : ''} onClick={() => setSection('winners')}><Award size={18} />Winner management</button>
          <button type="button" className={section === 'claims' ? styles.activeNav : ''} onClick={() => { setSection('claims'); loadClaims() }}><ShieldCheck size={18} />Claim review</button>
          {editing && <button type="button" className={section === 'edit' ? styles.activeNav : ''} onClick={() => setSection('edit')}><Settings size={18} />Edit giveaway</button>}
        </nav>
        <button type="button" className={styles.logout} onClick={() => logout().then(() => navigate('/login')).catch(() => navigate('/login'))}><LogOut size={18} />Log out</button>
      </aside>

      <main className={styles.content}>
        <header className={styles.header}>
          <div><p>ADMINISTRATION</p><h1>{section === 'overview' ? 'Overview' : section === 'giveaways' ? 'All giveaways' : section === 'create' ? 'Create giveaway' : section === 'winners' ? 'Winner management' : section === 'claims' ? 'Claim review' : 'Edit giveaway'}</h1></div>
          <span>{user.name}</span>
        </header>

        {message && <p className={message.type === 'success' ? styles.success : styles.error} role={message.type === 'success' ? 'status' : 'alert'}>{message.text}</p>}

        {(section === 'overview' || section === 'giveaways') && (
          <div className={styles.summaryGrid}>
            {summaryCards.map(([label, value]) => <section key={label}><span>{label}</span><strong>{value}</strong></section>)}
          </div>
        )}

        {section === 'overview' && (
          <section className={styles.panel}>
            <h2>Giveaway operations</h2>
            <p>Review all giveaway records or create a new draft. Status changes are subject to backend lifecycle rules.</p>
            <button type="button" className={styles.primaryAction} onClick={() => setSection('giveaways')}>View all giveaways</button>
          </section>
        )}

        {section === 'giveaways' && (
          <section className={styles.panel}>
            <div className={styles.tableToolbar}>
              <label><Search size={16} aria-hidden="true" /><input aria-label="Search giveaways" placeholder="Search title or slug" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
              <select aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); loadList({ status: event.target.value, page: 1 }) }}>
                <option value="">All statuses</option>
                {['DRAFT', 'UPCOMING', 'ACTIVE', 'ENDED', 'ARCHIVED'].map((item) => <option key={item}>{item}</option>)}
              </select>
              <button type="button" className={styles.secondaryAction} onClick={() => loadList({ page: 1 })}>Search</button>
            </div>
            {listLoading && <p role="status">Loading giveaways…</p>}
            {listError && <p className={styles.error} role="alert">{listError}</p>}
            {!listLoading && !listError && items.length === 0 && <p className={styles.empty}>No giveaways found.</p>}
            {!listLoading && items.length > 0 && (
              <div className={styles.tableWrap}>
                <table>
                  <thead><tr><th>Title</th><th>Slug</th><th>Status</th><th>Start</th><th>End</th><th>Prizes</th><th><span className={styles.visuallyHidden}>Actions</span></th></tr></thead>
                  <tbody>{items.map((giveaway) => (
                    <tr key={giveaway._id}>
                      <td>{giveaway.title}</td><td>{giveaway.slug}</td><td><span className={styles.statusBadge}>{giveaway.status}</span></td>
                      <td>{new Date(giveaway.startAt).toLocaleString()}</td><td>{new Date(giveaway.endAt).toLocaleString()}</td><td>{giveaway.prizes?.length || 0}</td>
                      <td><button type="button" className={styles.editButton} onClick={() => editGiveaway(giveaway)}>Edit</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {pagination.totalPages > 1 && (
              <div className={styles.pagination}>
                <button type="button" disabled={pagination.page <= 1} onClick={() => loadList({ page: pagination.page - 1 })}>Previous</button>
                <span>Page {pagination.page} of {pagination.totalPages}</span>
                <button type="button" disabled={pagination.page >= pagination.totalPages} onClick={() => loadList({ page: pagination.page + 1 })}>Next</button>
              </div>
            )}
          </section>
        )}

        {section === 'winners' && (
          <section className={styles.panel}>
            <h2>Manual administrator winner selection</h2>
            <p>Create private winner records only after the giveaway ends. Publishing does not replace existing published winners.</p>
            <div className={styles.tableToolbar}>
              <label>
                Giveaway
                <select value={winnerGiveawayId} onChange={(event) => { setWinnerGiveawayId(event.target.value); if (event.target.value) loadWinnerRecords(event.target.value) }}>
                  <option value="">Select a giveaway</option>
                  {items.map((giveaway) => <option key={giveaway._id} value={giveaway._id}>{giveaway.title}</option>)}
                </select>
              </label>
            </div>
            {winnerGiveawayId && (
              <form className={styles.form} onSubmit={addDraftWinner}>
                <div className={styles.fieldGrid}>
                  <label>Winner user ID<input value={winnerDraft.userId} onChange={(event) => setWinnerDraft((current) => ({ ...current, userId: event.target.value }))} required /></label>
                  <label>Prize
                    <select value={winnerDraft.prizeId} onChange={(event) => setWinnerDraft((current) => ({ ...current, prizeId: event.target.value }))} required>
                      <option value="">Select prize</option>
                      {(items.find((item) => item._id === winnerGiveawayId)?.prizes || []).map((prize) => <option key={prize._id} value={prize._id}>{prize.name}</option>)}
                    </select>
                  </label>
                  <label>Privacy-safe public display<input value={winnerDraft.publicDisplayId} onChange={(event) => setWinnerDraft((current) => ({ ...current, publicDisplayId: event.target.value }))} placeholder="A***2" /></label>
                  <label>Selection record<input value={winnerDraft.selectionMethod} onChange={(event) => setWinnerDraft((current) => ({ ...current, selectionMethod: event.target.value }))} required /></label>
                  <label>Claim deadline<input type="datetime-local" value={winnerDraft.claimDeadlineAt} onChange={(event) => setWinnerDraft((current) => ({ ...current, claimDeadlineAt: event.target.value }))} /></label>
                </div>
                <button className={styles.secondaryAction} type="submit" disabled={saving}>Create private winner record</button>
                <button className={styles.primaryAction} type="button" onClick={publishSelectedWinners} disabled={saving || winnerRecords.length === 0}>Publish winner records</button>
              </form>
            )}
            {winnerLoading ? <p role="status">Loading winner records…</p> : (
              <ul>
                {winnerRecords.map((winner) => <li key={winner.id || winner._id}>{winner.publicDisplayId || 'Public display ID not set'} — {winner.status} — prize {winner.prizeId}</li>)}
                {winnerRecords.length === 0 && winnerGiveawayId && <li>No winner records.</li>}
              </ul>
            )}
          </section>
        )}

        {section === 'claims' && (
          <section className={styles.panel}>
            <h2>Prize claim review</h2>
            <p>Claim details are visible only to administrators. Fulfilment means actual manual confirmation, not approval.</p>
            {claimLoading && <p role="status">Loading claims…</p>}
            {!claimLoading && claims.length === 0 && <p className={styles.empty}>No claims found.</p>}
            {claims.map((claim) => (
              <article key={claim._id} className={styles.prizeCard}>
                <p><strong>{claim.status}</strong> — claim {claim._id}</p>
                <button type="button" className={styles.secondaryAction} onClick={() => reviewClaim(claim._id)}>Review details</button>
              </article>
            ))}
            {selectedClaim && (
              <div className={styles.form}>
                <h3>Claim {selectedClaim.claimId || selectedClaim._id}</h3>
                <pre>{JSON.stringify(selectedClaim.claimData || {}, null, 2)}</pre>
                <div className={styles.prizeGrid}>
                  {['APPROVED', 'REJECTED', 'PROCESSING', 'COMPLETED', 'FULFILLED', 'EXPIRED'].map((nextStatus) => (
                    <button key={nextStatus} type="button" className={styles.secondaryAction} disabled={saving} onClick={() => updateClaimStatus(selectedClaim._id, nextStatus)}>{nextStatus}</button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {(section === 'create' || section === 'edit') && (
          <section className={styles.panel}>
            {section === 'edit' && editLoading
              ? <p role="status">Loading giveaway…</p>
              : <GiveawayForm initial={section === 'edit' ? editing : null} onSaved={onSaved} csrfToken={csrfToken} saving={saving} setSaving={setSaving} setMessage={setMessage} />}
          </section>
        )}
      </main>
    </section>
  )
}
