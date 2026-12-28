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
import Splash from '../components/Splash'
import { pages, sharedToken } from './pages'
import { createQueryClient } from './queryClient'
import { needsServer } from '../shared/native'

const ProjectIndex = lazy(pages.projects)
const ProjectWorkspace = lazy(pages.workspace)
const Library = lazy(pages.library)
const Share = lazy(pages.share)
const Trash = lazy(pages.trash)
const ThisPhone = lazy(pages.thisPhone)
const Similar = lazy(pages.similar)
const SortOut = lazy(pages.sortOut)
const People = lazy(pages.people)
const WhereElse = lazy(pages.whereElse)
const PhotoMap = lazy(pages.map)
const Switch = lazy(pages.switch)
const Devices = lazy(pages.devices)
const Galleries = lazy(pages.galleries)
const GalleryPage = lazy(pages.gallery)
const Creations = lazy(pages.creations)
const ColorProfiles = lazy(pages.colorProfiles)
const FilmProfile = lazy(pages.filmProfile)
const CreationEditor = lazy(pages.creationEditor)
const SharedGallery = lazy(pages.sharedGallery)

const NotFound = lazy(pages.notFound)
const OnlyWithServer = lazy(pages.onlyWithServer)

/** Without a server, the menus do not lead there, but an old address may. */
const withServer = (page: React.ReactElement) => (needsServer() ? <OnlyWithServer /> : page)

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
      <Suspense fallback={<div className="app-screen" />}>
        <Routes>
          <Route path="/" element={<ProjectIndex key="projects" />} />
          <Route path="/archive" element={<ProjectIndex key="archive" archiveMode />} />
          <Route path="/projects/:id" element={<ProjectWorkspace />} />
          <Route path="/library" element={<Library />} />
          <Route path="/share" element={withServer(<Share />)} />
          <Route path="/trash" element={withServer(<Trash />)} />
          <Route path="/this-phone" element={<ThisPhone />} />
          <Route path="/similar" element={withServer(<Similar />)} />
          <Route path="/sort-out" element={withServer(<SortOut />)} />
          <Route path="/people" element={withServer(<People />)} />
          <Route path="/where-else/:thingId" element={withServer(<WhereElse />)} />
          <Route path="/map" element={withServer(<PhotoMap />)} />
          <Route path="/switch" element={withServer(<Switch />)} />
          <Route path="/devices" element={withServer(<Devices />)} />
          <Route path="/galleries" element={withServer(<Galleries />)} />
          <Route path="/galleries/:id" element={withServer(<GalleryPage />)} />
          <Route path="/creations" element={withServer(<Creations />)} />
          <Route path="/creations/:id" element={withServer(<CreationEditor />)} />
          <Route path="/color-profiles" element={withServer(<ColorProfiles />)} />
          <Route path="/color-profiles/film/:id" element={withServer(<FilmProfile />)} />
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
  const { user, initializing } = useAuth()

  if (initializing) {
    return <Splash />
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
