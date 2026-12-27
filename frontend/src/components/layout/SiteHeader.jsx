import { useEffect, useRef, useState } from 'react'
import { Gift, Menu, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import styles from './SiteHeader.module.css'

function SiteHeader() {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const menuButtonRef = useRef(null)
  const { user, logout } = useAuth()

  useEffect(() => {
    if (!isMenuOpen) return undefined

    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        setIsMenuOpen(false)
        menuButtonRef.current?.focus()
      }
    }

    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [isMenuOpen])

  function closeMenu() {
    setIsMenuOpen(false)
  }

  return (
    <header className={styles.header}>
      <div className={`container ${styles.headerInner}`}>
        <Link className={styles.brand} to="/" aria-label="VELOOP Rewards home">
          <span className={styles.brandMark} aria-hidden="true">
            <Gift size={19} strokeWidth={1.8} />
          </span>
          <span className={styles.brandText}>
            <span className={styles.brandName}>VELOOP</span>
            <span className={styles.brandDescriptor}>REWARDS</span>
          </span>
        </Link>
        <button
          ref={menuButtonRef}
          className={styles.menuToggle}
          type="button"
          aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isMenuOpen}
          aria-controls="primary-navigation"
          onClick={() => setIsMenuOpen((open) => !open)}
        >
          {isMenuOpen
            ? <X size={20} aria-hidden="true" />
            : <Menu size={20} aria-hidden="true" />}
        </button>
        <nav
          id="primary-navigation"
          className={`${styles.navigation} ${isMenuOpen ? styles.navigationOpen : ''}`}
          aria-label="Primary"
        >
          <Link to="/#giveaways" onClick={closeMenu}>Giveaways</Link>
          <Link to="/#how-title" onClick={closeMenu}>How it works</Link>
          <Link to="/#winners" onClick={closeMenu}>Winners</Link>
          {user ? (
            <>
              <Link to="/dashboard" onClick={closeMenu}>Dashboard</Link>
              {user.roles?.includes('ADMIN') && <Link to="/admin" onClick={closeMenu}>Admin</Link>}
              <button type="button" onClick={() => { logout().catch(() => {}); closeMenu() }}>Logout</button>
            </>
          ) : (
            <>
              <Link to="/login" onClick={closeMenu}>Login</Link>
              <Link to="/register" onClick={closeMenu}>Register</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}

export default SiteHeader
