import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { authApi } from '../services/api.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [csrfToken, setCsrfToken] = useState(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState(null)
  const authRequestRef = useRef(null)
  const authVersionRef = useRef(0)

  useEffect(() => {
    let active = true
    const authVersion = authVersionRef.current
    authApi.me()
      .then((data) => {
        if (!active || authVersion !== authVersionRef.current) return
        setUser(data.user)
        setCsrfToken(data.csrfToken)
        setAuthError(null)
      })
      .catch((error) => {
        if (!active || authVersion !== authVersionRef.current) return
        if (error.status !== 401) {
          setUser(null)
          setAuthError(error)
        } else {
          setAuthError(null)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  async function runAuthRequest(submit) {
    if (authRequestRef.current) return authRequestRef.current

    authVersionRef.current += 1
    const request = (async () => {
      const { csrfToken: preAuthCsrfToken } = await authApi.preAuthCsrf()
      const data = await submit(preAuthCsrfToken)
      setUser(data.user)
      setCsrfToken(data.csrfToken)
      setAuthError(null)
      return data.user
    })()
    authRequestRef.current = request

    try {
      return await request
    } finally {
      if (authRequestRef.current === request) authRequestRef.current = null
    }
  }

  function register(payload) {
    return runAuthRequest((csrfToken) => authApi.register(payload, csrfToken))
  }

  function login(payload) {
    return runAuthRequest((csrfToken) => authApi.login(payload, csrfToken))
  }

  async function logout() {
    authVersionRef.current += 1
    try {
      await authApi.logout(csrfToken)
    } finally {
      setUser(null)
      setCsrfToken(null)
      setAuthError(null)
    }
  }

  const value = useMemo(() => ({
    user,
    csrfToken,
    loading,
    authError,
    register,
    login,
    logout,
  }), [user, csrfToken, loading, authError])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
