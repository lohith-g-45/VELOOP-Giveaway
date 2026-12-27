import { useMemo, useState } from 'react'
import { Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { authApi } from '../services/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import styles from './AuthPages.module.css'

function PasswordField({ id, label, value, onChange, autoComplete, onToggle, visible }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.passwordInput}>
        <LockKeyhole size={17} aria-hidden="true" />
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          aria-describedby={`${id}-error`}
          required
        />
        <button type="button" onClick={onToggle} aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}>
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  )
}

function getPasswordStrength(password) {
  if (!password) return { score: 0, label: 'Enter a password' }
  let score = 0
  if (password.length >= 8) score += 1
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1
  if (/\d/.test(password)) score += 1
  if (/[^A-Za-z0-9]/.test(password)) score += 1
  if (password.length >= 12) score += 1
  return {
    score,
    label: ['Very weak', 'Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'][score],
  }
}

export function LoginPage() {
  const [values, setValues] = useState({ email: '', password: '' })
  const [visible, setVisible] = useState(false)
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState('idle')
  const [serverError, setServerError] = useState('')
  const { login } = useAuth()
  const navigate = useNavigate()

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    const nextErrors = {}
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) nextErrors.email = 'Enter a valid email address.'
    if (!values.password) nextErrors.password = 'Enter your password.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    setStatus('loading')
    setServerError('')
    try {
      await login({ email: values.email, password: values.password })
      navigate('/dashboard', { replace: true })
    } catch (error) {
      setStatus('error')
      setServerError(error.code === 'RATE_LIMITED'
        ? 'Too many login attempts. Please wait and try again.'
        : error.code === 'CSRF_BOOTSTRAP_FAILED'
          ? error.message
          : error.code === 'INVALID_CREDENTIALS'
            ? 'The email or password is invalid.'
            : error.code === 'ACCOUNT_UNAVAILABLE'
              ? 'This account is unavailable.'
              : error.message || 'Login could not be completed.')
    }
  }

  return (
    <section className={`container ${styles.page}`}>
      <div className={styles.panel}>
        <p className={styles.eyebrow}>INDEPENDENT ACCOUNT</p>
        <h1>Welcome back</h1>
        <p className={styles.intro}>Sign in once independent account authentication is connected.</p>
        {serverError && <div className={styles.notice} role="alert"><LockKeyhole size={20} /><div><strong>Login unavailable</strong><p>{serverError}</p></div></div>}
        {
          <form onSubmit={submit} noValidate>
            <div className={styles.field}>
              <label htmlFor="login-email">Email</label>
              <div className={styles.input}>
                <Mail size={17} aria-hidden="true" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  value={values.email}
                  onChange={(event) => update('email', event.target.value)}
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby="login-email-error"
                  required
                />
              </div>
              {errors.email && <span className={styles.error} id="login-email-error">{errors.email}</span>}
            </div>
            <PasswordField
              id="login-password"
              label="Password"
              value={values.password}
              onChange={(event) => update('password', event.target.value)}
              autoComplete="current-password"
              visible={visible}
              onToggle={() => setVisible((current) => !current)}
            />
            {errors.password && <span className={styles.error} id="login-password-error">{errors.password}</span>}
            <div className={styles.options}>
              <Link to="/forgot-password">Forgot password?</Link>
            </div>
            <button className={styles.primary} type="submit" disabled={status === 'loading'}>
              {status === 'loading' ? 'Preparing secure sign-in…' : 'Continue'}
            </button>
            <p className={styles.switch}>New here? <Link to="/register">Create an account</Link></p>
          </form>
        }
      </div>
    </section>
  )
}

export function RegisterPage() {
  const [values, setValues] = useState({ name: '', email: '', password: '', confirmPassword: '', accepted: false })
  const [visible, setVisible] = useState({ password: false, confirm: false })
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState('idle')
  const [serverError, setServerError] = useState('')
  const strength = useMemo(() => getPasswordStrength(values.password), [values.password])
  const { register } = useAuth()
  const navigate = useNavigate()

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    const nextErrors = {}
    if (values.name.trim().length < 2) nextErrors.name = 'Enter your full name.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) nextErrors.email = 'Enter a valid email address.'
    if (values.password.length < 8) nextErrors.password = 'Use at least 8 characters.'
    if (!/[a-z]/.test(values.password) || !/[A-Z]/.test(values.password) || !/\d/.test(values.password)) {
      nextErrors.password = 'Use uppercase, lowercase and numeric characters.'
    }
    if (values.confirmPassword !== values.password) nextErrors.confirmPassword = 'Passwords do not match.'
    if (!values.accepted) nextErrors.accepted = 'Accept the terms to continue.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    setStatus('loading')
    setServerError('')
    try {
      await register({
        name: values.name,
        email: values.email,
        password: values.password,
      })
      navigate('/dashboard', { replace: true })
    } catch (error) {
      setStatus('error')
      setServerError(error.code === 'RATE_LIMITED'
        ? 'Too many registration attempts. Please wait and try again.'
        : error.code === 'CSRF_BOOTSTRAP_FAILED'
          ? error.message
          : error.code === 'EMAIL_ALREADY_REGISTERED'
            ? 'An account with this email already exists.'
            : error.message || 'Registration could not be completed.')
    }
  }

  return (
    <section className={`container ${styles.page}`}>
      <div className={styles.panel}>
        <p className={styles.eyebrow}>INDEPENDENT ACCOUNT</p>
        <h1>Create account</h1>
        <p className={styles.intro}>This application-owned account flow will require a backend in a later phase.</p>
        {serverError && <div className={styles.notice} role="alert"><UserRound size={20} /><div><strong>Registration unavailable</strong><p>{serverError}</p></div></div>}
        {
          <form onSubmit={submit} noValidate>
            <div className={styles.field}>
              <label htmlFor="register-name">Full name</label>
              <div className={styles.input}>
                <UserRound size={17} aria-hidden="true" />
                <input id="register-name" name="name" value={values.name} onChange={(event) => update('name', event.target.value)} autoComplete="name" required />
              </div>
              {errors.name && <span className={styles.error}>{errors.name}</span>}
            </div>
            <div className={styles.field}>
              <label htmlFor="register-email">Email</label>
              <div className={styles.input}>
                <Mail size={17} aria-hidden="true" />
                <input id="register-email" name="email" type="email" value={values.email} onChange={(event) => update('email', event.target.value)} autoComplete="email" required />
              </div>
              {errors.email && <span className={styles.error}>{errors.email}</span>}
            </div>
            <PasswordField id="register-password" label="Password" value={values.password} onChange={(event) => update('password', event.target.value)} autoComplete="new-password" visible={visible.password} onToggle={() => setVisible((current) => ({ ...current, password: !current.password }))} />
            {errors.password && <span className={styles.error}>{errors.password}</span>}
            {values.password && (
              <div className={styles.strength} aria-live="polite">
                <div className={styles.strengthBars}>
                  {[1, 2, 3, 4, 5].map((bar) => <span key={bar} className={bar <= strength.score ? styles.strengthActive : ''} />)}
                </div>
                <span>{strength.label}</span>
              </div>
            )}
            <PasswordField id="register-confirm" label="Confirm password" value={values.confirmPassword} onChange={(event) => update('confirmPassword', event.target.value)} autoComplete="new-password" visible={visible.confirm} onToggle={() => setVisible((current) => ({ ...current, confirm: !current.confirm }))} />
            {errors.confirmPassword && <span className={styles.error}>{errors.confirmPassword}</span>}
            <label className={styles.terms}>
              <input type="checkbox" checked={values.accepted} onChange={(event) => update('accepted', event.target.checked)} />
              I accept the Terms and Privacy information for this independent application.
            </label>
            {errors.accepted && <span className={styles.error}>{errors.accepted}</span>}
            <button className={styles.primary} type="submit" disabled={status === 'loading'}>
              {status === 'loading' ? 'Preparing secure registration…' : 'Create account'}
            </button>
            <p className={styles.switch}>Already have an account? <Link to="/login">Sign in</Link></p>
          </form>
        }
      </div>
    </section>
  )
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [serverError, setServerError] = useState('')
  const [loading, setLoading] = useState(false)

  return (
    <section className={`container ${styles.page}`}>
      <div className={styles.panel}>
        <p className={styles.eyebrow}>ACCOUNT RECOVERY</p>
        <h1>Reset password</h1>
        <p className={styles.intro}>Password reset is not available until independent authentication is connected.</p>
        {pending ? (
          <div className={styles.notice} role="status">
            <LockKeyhole size={20} />
            <div><strong>Reset request not sent</strong><p>No email was requested or sent.</p></div>
          </div>
        ) : (
          <form onSubmit={async (event) => {
            event.preventDefault()
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
              setError('Enter a valid email address.')
              return
            }
            setLoading(true)
            setServerError('')
            try {
              await authApi.forgotPassword(email)
              setPending(true)
            } catch (requestError) {
              setServerError(requestError.message || 'Password reset could not be processed.')
            } finally {
              setLoading(false)
            }
          }} noValidate>
            <div className={styles.field}>
              <label htmlFor="forgot-email">Email</label>
              <div className={styles.input}><Mail size={17} /><input id="forgot-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></div>
              {error && <span className={styles.error}>{error}</span>}
              {serverError && <span className={styles.error}>{serverError}</span>}
            </div>
            <button className={styles.primary} type="submit" disabled={loading}>{loading ? 'Checking…' : 'Request reset'}</button>
          </form>
        )}
        <p className={styles.switch}><Link to="/login">Return to login</Link></p>
      </div>
    </section>
  )
}
