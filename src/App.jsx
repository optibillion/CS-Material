import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { useEffect } from 'react'
import { useAuthStore } from './store/authStore'

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000

import Login from './pages/auth/Login'
import AdminLayout from './components/AdminLayout'
import IssuerLayout from './components/IssuerLayout'
import AccountantLayout from './components/AccountantLayout'
import WebsiteSupportLayout from './components/WebsiteSupportLayout'

// Admin pages
import AdminDashboard from './pages/admin/Dashboard'
import AdminStudents from './pages/admin/Students'
import AdminBooks from './pages/admin/Books'
import BookPrices from './pages/admin/BookPrices'
import AdminBundles from './pages/admin/Bundles'
import AdminIssuances from './pages/admin/Issuances'
import AdminSales from './pages/admin/Sales'
import AdminWebsiteOrders from './pages/admin/WebsiteOrders'
import AdminWebsiteFailedOrders from './pages/admin/WebsiteFailedOrders'
import AdminAllotments from './pages/admin/Allotments'
import DistributorsLedger from './pages/admin/DistributorsLedger'
import DistributorLedgerDetail from './pages/admin/DistributorLedgerDetail'
import AdminInventory from './pages/admin/Inventory'
import AdminUsers from './pages/admin/Users'
import AdminReports from './pages/admin/Reports'
import AdminAuditLog from './pages/admin/AuditLog'
import AdminBatches from './pages/admin/Batches'
import AdminCourses from './pages/admin/Courses'
import StudentDetail from './pages/admin/StudentDetail'
import AdminIssue from './pages/admin/Issue'
import InstitutionDetail from './pages/admin/InstitutionDetail'

// Accountant pages
import AccountantDashboard from './pages/accountant/Dashboard'
import AccountantSalesView from './pages/accountant/SalesView'

// Issuer pages
import IssuerDashboard from './pages/issuer/Dashboard'
import IssuerStudents from './pages/issuer/Students'
import IssuerIssue from './pages/issuer/Issue'
import IssuerSales from './pages/issuer/Sales'
import IssuerStudentDetail from './pages/issuer/StudentDetail'

// Shared pages
import Bags from './pages/shared/Bags'
import Internal from './pages/shared/Internal'

function ProtectedAdmin({ children }) {
  const { user, isAdmin, isViewAdmin, isWebsiteSupport } = useAuthStore()
  if (!user) return <Navigate to="/login" replace />
  if (isWebsiteSupport) return <Navigate to="/website-support" replace />
  if (!isAdmin && !isViewAdmin) return <Navigate to="/issuer" replace />
  return children
}

// Guards routes that a view-only admin must never reach at all (Users, Audit Log)
function ProtectedFullAdmin({ children }) {
  const { user, isAdmin } = useAuthStore()
  if (!user) return <Navigate to="/login" replace />
  if (!isAdmin) return <Navigate to="/admin" replace />
  return children
}

function ProtectedIssuer({ children }) {
  const { user, isAccountant, isViewAdmin, isWebsiteSupport } = useAuthStore()
  if (!user) return <Navigate to="/login" replace />
  if (isViewAdmin) return <Navigate to="/admin" replace />
  if (isAccountant) return <Navigate to="/accountant" replace />
  if (isWebsiteSupport) return <Navigate to="/website-support" replace />
  return children
}

function ProtectedAccountant({ children }) {
  const { user, isAccountant, isWebsiteSupport } = useAuthStore()
  if (!user) return <Navigate to="/login" replace />
  if (isWebsiteSupport) return <Navigate to="/website-support" replace />
  if (!isAccountant) return <Navigate to="/issuer" replace />
  return children
}

function ProtectedWebsiteSupport({ children }) {
  const { user, isWebsiteSupport } = useAuthStore()
  if (!user) return <Navigate to="/login" replace />
  if (!isWebsiteSupport) return <Navigate to="/issuer" replace />
  return children
}

function SessionGuard() {
  const { loginAt, logout } = useAuthStore()

  useEffect(() => {
    // Only enforce the 30-day local timeout.
    // Supabase autoRefreshToken handles JWT renewal silently — listening to
    // onAuthStateChange caused spurious logouts because INITIAL_SESSION fires
    // with null while the token refresh is still in flight.
    if (loginAt && Date.now() - loginAt > THIRTY_DAYS_MS) {
      logout()
    }
  }, [])

  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <SessionGuard />
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: '#1e1e35',
            color: '#f1f1f1',
            border: '1px solid #2a2a45',
            fontFamily: 'Outfit, sans-serif'
          }
        }}
      />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Navigate to="/login" replace />} />

        {/* Admin routes */}
        <Route path="/admin" element={<ProtectedAdmin><AdminLayout /></ProtectedAdmin>}>
          <Route index element={<AdminDashboard />} />
          <Route path="students" element={<AdminStudents />} />
          <Route path="books" element={<AdminBooks />} />
          <Route path="book-prices" element={<BookPrices />} />
          <Route path="bundles" element={<AdminBundles />} />
          <Route path="issuances" element={<AdminIssuances />} />
          <Route path="sales" element={<AdminSales />} />
          <Route path="website-orders" element={<AdminWebsiteOrders />} />
          <Route path="website-failed-orders" element={<AdminWebsiteFailedOrders />} />
          <Route path="allotments" element={<AdminAllotments />} />
          <Route path="allotments/:id" element={<InstitutionDetail />} />
          <Route path="distributors-ledger" element={<DistributorsLedger />} />
          <Route path="distributors-ledger/:id" element={<DistributorLedgerDetail />} />
          <Route path="inventory" element={<AdminInventory />} />
          <Route path="users" element={<ProtectedFullAdmin><AdminUsers /></ProtectedFullAdmin>} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="audit" element={<ProtectedFullAdmin><AdminAuditLog /></ProtectedFullAdmin>} />
          <Route path="batches" element={<AdminBatches />} />
          <Route path="courses" element={<AdminCourses />} />
          <Route path="issue" element={<AdminIssue />} />
          <Route path="bags" element={<Bags />} />
          <Route path="internal" element={<Internal />} />
          <Route path="students/:id" element={<StudentDetail />} />
        </Route>

        {/* Issuer routes */}
        <Route path="/issuer" element={<ProtectedIssuer><IssuerLayout /></ProtectedIssuer>}>
          <Route index element={<IssuerDashboard />} />
          <Route path="students" element={<IssuerStudents />} />
          <Route path="issue" element={<IssuerIssue />} />
          <Route path="sales" element={<IssuerSales />} />
          <Route path="students/:id" element={<IssuerStudentDetail />} />
          <Route path="bags" element={<Bags />} />
          <Route path="internal" element={<Internal />} />
          <Route path="allotments" element={<AdminAllotments />} />
          <Route path="allotments/:id" element={<InstitutionDetail />} />
          <Route path="distributors-ledger" element={<DistributorsLedger />} />
          <Route path="distributors-ledger/:id" element={<DistributorLedgerDetail />} />
          <Route path="inventory" element={<AdminInventory />} />
          <Route path="books" element={<BookPrices />} />
          <Route path="website-orders" element={<AdminWebsiteOrders />} />
          <Route path="website-failed-orders" element={<AdminWebsiteFailedOrders />} />
        </Route>

        {/* Accountant routes */}
        <Route path="/accountant" element={<ProtectedAccountant><AccountantLayout /></ProtectedAccountant>}>
          <Route index element={<AccountantDashboard />} />
          <Route path="allotments" element={<AdminAllotments />} />
          <Route path="allotments/:id" element={<InstitutionDetail />} />
          <Route path="distributors-ledger" element={<DistributorsLedger />} />
          <Route path="distributors-ledger/:id" element={<DistributorLedgerDetail />} />
          <Route path="inventory" element={<AdminInventory />} />
          <Route path="sales" element={<AccountantSalesView />} />
          <Route path="books" element={<BookPrices />} />
        </Route>

        {/* Website Support routes */}
        <Route path="/website-support" element={<ProtectedWebsiteSupport><WebsiteSupportLayout /></ProtectedWebsiteSupport>}>
          <Route index element={<Navigate to="website-orders" replace />} />
          <Route path="website-orders" element={<AdminWebsiteOrders />} />
          <Route path="website-failed-orders" element={<AdminWebsiteFailedOrders />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
