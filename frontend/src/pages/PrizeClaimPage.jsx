import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, Clock3, ShieldCheck } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import styles from './PrizeClaimPage.module.css'
import { accountApi, giveawayApi } from '../services/api.js'
import { useAuth } from '../context/AuthContext.jsx'

export default function PrizeClaimPage() {
  const { id } = useParams()
  const { user, csrfToken, loading: authLoading } = useAuth()
  const [prizeType, setPrizeType] = useState('physical')
  const [values, setValues] = useState({
    recipientName: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    postalCode: '',
    country: '',
    email: '',
    confirmEmail: '',
  })
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState('checking')
  const [claimStatus, setClaimStatus] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [giveawayId, setGiveawayId] = useState(null)
  const submissionLocked = useRef(false)

  const isPhysical = prizeType === 'physical'

  useEffect(() => {
    let active = true
    if (authLoading) return () => { active = false }
    if (!user) {
      setStatus('signed-out')
      setLoadError('')
      return () => { active = false }
    }
    setStatus('checking')
    setLoadError('')
    giveawayApi.details(id).then((giveaway) =>
      accountApi.claimStatus(giveaway._id).then((claim) => ({ giveaway, claim }))
    ).then(({ giveaway, claim }) => {
      if (!active) return
      setPrizeType(claim.prizeType === 'PHYSICAL' ? 'physical' : 'digital')
      setGiveawayId(giveaway._id)
      setClaimStatus(claim)
      setStatus(claim.status === 'NOT_SUBMITTED' ? 'eligible' : 'submitted')
    }).catch((error) => {
      if (!active) return
      if (error.status === 401) setStatus('signed-out')
      else if (error.status === 403) setStatus('not-eligible')
      else setStatus('error')
      setLoadError(error.message || 'Claim status could not be verified.')
    })
    return () => { active = false }
  }, [id, user, authLoading])
  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }))
  }

  async function validate(event) {
    event.preventDefault()
    setSubmitError('')
    const nextErrors = {}
    if (isPhysical) {
      if (values.recipientName.trim().length < 2) nextErrors.recipientName = 'Enter the recipient name.'
      if (!values.phone.trim()) nextErrors.phone = 'Enter a contact number.'
      if (values.address.trim().length < 5) nextErrors.address = 'Enter a complete address.'
      if (!values.city.trim()) nextErrors.city = 'Enter a city.'
      if (!values.state.trim()) nextErrors.state = 'Enter a state or region.'
      if (!values.postalCode.trim()) nextErrors.postalCode = 'Enter a postal code.'
      if (!values.country.trim()) nextErrors.country = 'Enter a country.'
    } else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) nextErrors.email = 'Enter a valid recipient email.'
      if (values.confirmEmail !== values.email) nextErrors.confirmEmail = 'Email addresses do not match.'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    if (submissionLocked.current || !giveawayId || !csrfToken) return
    submissionLocked.current = true
    setStatus('submitting')
    try {
      const payload = isPhysical
        ? {
            fullName: values.recipientName.trim(),
            phone: values.phone.trim(),
            address: values.address.trim(),
            city: values.city.trim(),
            state: values.state.trim(),
            pinCode: values.postalCode.trim(),
            country: values.country.trim(),
          }
        : { email: values.email.trim() }
      const result = await accountApi.submitClaim(giveawayId, null, payload, csrfToken)
      setClaimStatus(result)
      setStatus('submitted')
    } catch (error) {
      setSubmitError(error.message || 'The claim could not be submitted.')
      setStatus('eligible')
    } finally {
      submissionLocked.current = false
    }
  }

  const statusCopy = useMemo(() => ({
    checking: 'Verifying your authenticated published-winner status.',
    'signed-out': 'Sign in to verify whether you are eligible to submit a prize claim.',
    'not-eligible': 'Winner eligibility could not be confirmed. No claim has been submitted.',
    eligible: 'You are verified as a published winner. Complete the form only for the prize type shown.',
    submitting: 'Submitting your claim securely. Do not refresh or submit again.',
    submitted: 'Your claim was submitted. Manual administrator review is required.',
    error: 'Claim status could not be loaded.',
  }), [])

  return (
    <section className={`container ${styles.page}`}>
      <Link className={styles.back} to={`/giveaways/${id}`}><ArrowLeft size={16} /> Back to giveaway</Link>
      <div className={styles.layout}>
        <aside className={styles.summary}>
          <p className={styles.eyebrow}>PRIZE CLAIM</p>
          <h1>Claim information</h1>
          <p>Claim access is available only after independent authentication and published winner verification.</p>
          <div className={`${styles.statusCard} ${status === 'submitted' ? styles.pending : ''}`} role="status">
            {status === 'submitted' || status === 'submitting' ? <Clock3 size={20} /> : <ShieldCheck size={20} />}
            <div>
              <strong>{status === 'checking' ? 'Checking eligibility' : status === 'submitted' ? 'Claim submitted' : status === 'eligible' ? 'Eligible winner' : 'Eligibility not verified'}</strong>
              <span>{loadError || statusCopy[status]}</span>
            </div>
          </div>
        </aside>

        <div className={styles.formPanel}>
          <div className={styles.typeTabs} role="tablist" aria-label="Prize type">
            <button type="button" role="tab" aria-selected={isPhysical} onClick={() => { setPrizeType('physical'); setErrors({}); }}>Physical prize</button>
            <button type="button" role="tab" aria-selected={!isPhysical} onClick={() => { setPrizeType('digital'); setErrors({}); }}>Digital prize</button>
          </div>

          <form onSubmit={validate} noValidate>
            {isPhysical ? (
              <div className={styles.fields}>
                <Field label="Recipient name" name="recipientName" value={values.recipientName} onChange={update} error={errors.recipientName} />
                <Field label="Contact details" name="phone" value={values.phone} onChange={update} error={errors.phone} />
                <Field label="Address" name="address" value={values.address} onChange={update} error={errors.address} wide />
                <Field label="City" name="city" value={values.city} onChange={update} error={errors.city} />
                <Field label="State" name="state" value={values.state} onChange={update} error={errors.state} />
                <Field label="Postal code" name="postalCode" value={values.postalCode} onChange={update} error={errors.postalCode} />
                <Field label="Country" name="country" value={values.country} onChange={update} error={errors.country} />
              </div>
            ) : (
              <div className={styles.fields}>
                <Field label="Recipient email" name="email" type="email" value={values.email} onChange={update} error={errors.email} wide />
                <Field label="Confirm recipient email" name="confirmEmail" type="email" value={values.confirmEmail} onChange={update} error={errors.confirmEmail} wide />
              </div>
            )}
            <div className={styles.privacy}>
              <ShieldCheck size={18} />
              <p><strong>Privacy and fulfilment notice</strong><br />Claim information is stored securely for manual administrator review. This standalone application does not deliver packages or issue vouchers; fulfilment is confirmed only by an authorized administrator after actual manual handling.</p>
            </div>
            {submitError && <p className={styles.error} role="alert">{submitError}</p>}
            {status === 'submitted' ? (
              <div className={styles.confirmation} role="status">
                <CheckCircle2 size={20} />
                <div><strong>Claim submitted</strong><span>Status: {claimStatus?.status || 'SUBMITTED'}. Actual delivery or voucher issuance requires manual administrator handling.</span></div>
              </div>
            ) : status === 'eligible' ? (
              <button className={styles.submit} type="submit" disabled={!csrfToken || submissionLocked.current}>
                {status === 'submitting' ? 'Submitting…' : 'Submit claim'}
              </button>
            ) : (
              <button className={styles.submit} type="submit" disabled={status === 'checking'}>Review claim</button>
            )}
          </form>
        </div>
      </div>
    </section>
  )
}

function Field({ label, name, value, onChange, error, type = 'text', wide = false }) {
  return (
    <div className={`${styles.field} ${wide ? styles.wide : ''}`}>
      <label htmlFor={name}>{label}</label>
      {name === 'address'
        ? <textarea id={name} name={name} value={value} onChange={(event) => onChange(name, event.target.value)} rows="3" />
        : <input id={name} name={name} type={type} value={value} onChange={(event) => onChange(name, event.target.value)} />}
      {error && <span className={styles.error}>{error}</span>}
    </div>
  )
}
