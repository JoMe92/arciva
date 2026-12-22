import React, { Suspense, lazy, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { BulkExportProvider } from '../shared/bulkExport/BulkImageExportContext'
import BulkExportIndicator from '../components/BulkExportIndicator'
import PwaInstallPrompt from '../components/PwaInstallPrompt'
import { AuthProvider, useAuth } from '../features/auth/AuthContext'
import AuthGate from '../features/auth/AuthGate'
import Splash from '../components/Splash'

const ProjectIndex = lazy(() => import('../pages/ProjectIndex'))
const ProjectWorkspace = lazy(() => import('../features/workspace'))
const Library = lazy(() => import('../pages/Library'))
const Share = lazy(() => import('../pages/Share'))
const Trash = lazy(() => import('../pages/Trash'))

const AppRoutes: React.FC = () => (
  <BrowserRouter>
    <Suspense fallback={<div className="app-screen" />}>
      <Routes>
        <Route path="/" element={<ProjectIndex key="projects" />} />
        <Route path="/archive" element={<ProjectIndex key="archive" archiveMode />} />
        <Route path="/projects/:id" element={<ProjectWorkspace />} />
        <Route path="/library" element={<Library />} />
        <Route path="/share" element={<Share />} />
        <Route path="/trash" element={<Trash />} />
        <Route path="/hub" element={<Navigate to="/library" replace />} />
        {/* fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  </BrowserRouter>
)

const ProtectedApp: React.FC = () => {
  const { user, initializing } = useAuth()

  if (initializing) {
    return <Splash />
  }

  if (!user) {
    return <AuthGate />
  }

  return (
    <BulkExportProvider>
      <AppRoutes />
      <BulkExportIndicator />
      <PwaInstallPrompt />
    </BulkExportProvider>
  )
}

export default function App() {
  const [client] = useState(() => new QueryClient())

  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <ProtectedApp />
      </AuthProvider>
    </QueryClientProvider>
  )
}
