import { Link, Route, Routes } from 'react-router-dom'
import SiteFooter from './components/layout/SiteFooter.jsx'
import SiteHeader from './components/layout/SiteHeader.jsx'
import GiveawayDetailsPage from './pages/GiveawayDetailsPage.jsx'
import GiveawayHomePage from './pages/GiveawayHomePage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import PrizeClaimPage from './pages/PrizeClaimPage.jsx'
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages.jsx'
import AdminDashboardPage from './pages/AdminDashboardPage.jsx'

function NotFoundPage() {
  return (
    <section className="container page-placeholder" aria-labelledby="not-found-title">
      <p className="page-placeholder__eyebrow">VELOOP REWARDS</p>
      <h1 id="not-found-title">Page not found</h1>
      <p className="page-placeholder__copy">
        The requested route is not available in this application.
      </p>
      <Link className="page-placeholder__link" to="/">
        Return to Giveaway Home
      </Link>
    </section>
  )
}

function App() {
  return (
    <div className="app-shell">
      <SiteHeader />
      <main id="main-content" className="app-main">
        <Routes>
          <Route path="/" element={<GiveawayHomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/giveaways/:id/claim" element={<PrizeClaimPage />} />
          <Route path="/giveaways/:id" element={<GiveawayDetailsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <SiteFooter />
    </div>
  )
}

export default App
