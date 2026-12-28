import React, { Suspense, lazy, useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import AppMenu from '../components/AppMenu'
import MobileDataQuestion from '../features/phone/MobileDataQuestion'
import OfflineNotice from '../components/OfflineNotice'
import NewVersion from '../components/NewVersion'
import OwnerQuestions from '../components/OwnerQuestions'
import PageBoundary from '../components/PageBoundary'
import { PageNotices } from '../components/PageNotices'
import PwaInstallPrompt from '../components/PwaInstallPrompt'
import NewDeviceNotice from '../features/auth/NewDeviceNotice'
import { AuthProvider, useAuth } from '../features/auth/AuthContext'
import AuthGate from '../features/auth/AuthGate'
import SecondFactorGate from '../features/auth/SecondFactorGate'
import Agent from '../features/agent/Agent'
import TakenOverNotice from '../features/devices/TakenOverNotice'
import PhoneAiQuestion from '../features/phone/PhoneAiQuestion'
import PhoneQuestions from '../features/phone/PhoneQuestions'
import { LibraryUpdates } from '../features/hub/libraryUpdates'
import CardStatus from '../features/hub/components/CardStatus'
import DamagedPhotosNotice from '../features/hub/components/DamagedPhotosNotice'
import SharedIntoApp from '../features/hub/SharedIntoApp'
import ImportNotice from '../features/hub/components/ImportNotice'
import ImportStatus from '../features/hub/components/ImportStatus'
import Splash, { PageLoading } from '../components/Splash'
import StartWaits from '../features/auth/StartWaits'
import { lazyFile } from '../components/lazyFile'
import PageWaits from './PageWaits'
import { pages, sharedToken } from './pages'
import { createQueryClient } from './queryClient'

const ProjectIndex = lazyFile(pages.projects, PageWaits)
const ProjectWorkspace = lazyFile(pages.workspace, PageWaits)
const Library = lazyFile(pages.library, PageWaits)
const Share = lazyFile(pages.share, PageWaits)
const Trash = lazyFile(pages.trash, PageWaits)
const ThisPhone = lazyFile(pages.thisPhone, PageWaits)
const Similar = lazyFile(pages.similar, PageWaits)
const SortOut = lazyFile(pages.sortOut, PageWaits)
const People = lazyFile(pages.people, PageWaits)
const WhereElse = lazyFile(pages.whereElse, PageWaits)
const PhotoMap = lazyFile(pages.map, PageWaits)
const Switch = lazyFile(pages.switch, PageWaits)
const Devices = lazyFile(pages.devices, PageWaits)
const Galleries = lazyFile(pages.galleries, PageWaits)
const GalleryPage = lazyFile(pages.gallery, PageWaits)
const Creations = lazyFile(pages.creations, PageWaits)
const ColorProfiles = lazyFile(pages.colorProfiles, PageWaits)
const FilmProfile = lazyFile(pages.filmProfile, PageWaits)
const CreationEditor = lazyFile(pages.creationEditor, PageWaits)
const SharedGallery = lazy(pages.sharedGallery)

const NotFound = lazyFile(pages.notFound, PageWaits)

const AppRoutes: React.FC = () => (
  <BrowserRouter>
    <PageNotices>
      <NewDeviceNotice />
      <TakenOverNotice />
      <ImportNotice />
      <DamagedPhotosNotice />
      <PhoneQuestions />
      <OwnerQuestions />
      <NewVersion />
    </PageNotices>
    <PageBoundary>
      <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/" element={<ProjectIndex key="projects" />} />
          <Route path="/archive" element={<ProjectIndex key="archive" archiveMode />} />
          <Route path="/projects/:id" element={<ProjectWorkspace />} />
          <Route path="/library" element={<Library />} />
          <Route path="/share" element={<Share />} />
          <Route path="/trash" element={<Trash />} />
          <Route path="/this-phone" element={<ThisPhone />} />
          <Route path="/similar" element={<Similar />} />
          <Route path="/sort-out" element={<SortOut />} />
          <Route path="/people" element={<People />} />
          <Route path="/where-else/:thingId" element={<WhereElse />} />
          <Route path="/map" element={<PhotoMap />} />
          <Route path="/switch" element={<Switch />} />
          <Route path="/devices" element={<Devices />} />
          <Route path="/galleries" element={<Galleries />} />
          <Route path="/galleries/:id" element={<GalleryPage />} />
          <Route path="/creations" element={<Creations />} />
          <Route path="/creations/:id" element={<CreationEditor />} />
          <Route path="/color-profiles" element={<ColorProfiles />} />
          <Route path="/color-profiles/film/:id" element={<FilmProfile />} />
          <Route path="/hub" element={<Navigate to="/library" replace />} />
          {/* fallback */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </PageBoundary>
    <Agent />
    <SharedIntoApp />
    <PhoneAiQuestion />
    <AppMenu />
  </BrowserRouter>
)

const ProtectedApp: React.FC = () => {
  const { user, initializing, waitsFor } = useAuth()

  if (initializing) {
    return waitsFor ? <StartWaits for={waitsFor} /> : <Splash />
  }

  if (!user) {
    return <AuthGate />
  }

  if (user.second_factor_missing) {
    return <SecondFactorGate />
  }

  return (
    <>
      <AppRoutes />
      <ImportStatus />
      <CardStatus />
      <OfflineNotice />
      <MobileDataQuestion />
      <LibraryUpdates />
      <PwaInstallPrompt />
    </>
  )
}

export default function App() {
  const [client] = useState(createQueryClient)
  const [token] = useState(() => sharedToken(window.location.pathname))

  return (
    <QueryClientProvider client={client}>
      {token ? (
        // Visitors have no account, so nothing here may ask for one.
        <Suspense fallback={<div className="app-screen" />}>
          <SharedGallery token={token} />
        </Suspense>
      ) : (
        <AuthProvider>
          <ProtectedApp />
        </AuthProvider>
      )}
    </QueryClientProvider>
  )
}
