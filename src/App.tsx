import type { ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'
import Login from './pages/Login'
import AuthCallback from './pages/AuthCallback'
import Dashboard from './pages/Dashboard'
import Transactions from './pages/Transactions'
import Budgets from './pages/Budgets'
import Investments from './pages/Investments'
import Loans from './pages/Loans'
import Goals from './pages/Goals'
import Bills from './pages/Bills'
import Settings from './pages/Settings'

function FullAccessOnly({ children }: { children: ReactNode }) {
  const { role } = useAuth()
  if (role !== 'admin' && role !== 'standard') return <Navigate to="/investments" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route
            index
            element={
              <FullAccessOnly>
                <Dashboard />
              </FullAccessOnly>
            }
          />
          <Route
            path="transactions"
            element={
              <FullAccessOnly>
                <Transactions />
              </FullAccessOnly>
            }
          />
          <Route
            path="budgets"
            element={
              <FullAccessOnly>
                <Budgets />
              </FullAccessOnly>
            }
          />
          <Route path="investments" element={<Investments />} />
          <Route path="loans" element={<Loans />} />
          <Route path="goals" element={<Goals />} />
          <Route
            path="bills"
            element={
              <FullAccessOnly>
                <Bills />
              </FullAccessOnly>
            }
          />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Routes>
    </AuthProvider>
  )
}
