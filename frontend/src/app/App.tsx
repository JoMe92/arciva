import React, { Suspense, useLayoutEffect, useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, RouterProvider, Routes, Route, Navigate } from 'react-router-dom'
import AppMenu from '../components/AppMenu'
import DownloadNotice from '../features/phone/DownloadNotice'
import MobileDataQuestion from '../features/phone/MobileDataQuestion'
import OfflineNotice from '../components/OfflineNotice'
import NewVersion from '../components/NewVersion'
import UpdateNotice from '../components/UpdateNotice'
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
import LibrarySwitch from '../features/phone/LibrarySwitch'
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
import { pages } from './pages'
import { createQueryClient } from './queryClient'
import { isNative, needsServer } from '../shared/native'

const ProjectIndex = lazyFile(pages.projects, PageWaits)
const ProjectWorkspace = lazyFile(pages.workspace, PageWaits)
const Library = lazyFile(pages.library, PageWaits)
const Share = lazyFile(pages.share, PageWaits)
const Trash = lazyFile(pages.trash, PageWaits)
const ThisPhone = lazyFile(pages.thisPhone, PageWaits)
const Similar = lazyFile(pages.similar, PageWaits)
const SortOut = lazyFile(pages.sortOut, PageWaits)
const People = lazyFile(pages.people, PageWaits)
const Person = lazyFile(pages.person, PageWaits)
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

const NotFound = lazyFile(pages.notFound, PageWaits)
const OnlyWithServer = lazyFile(pages.onlyWithServer, PageWaits)

/** Without a server, the menus do not lead there, but an old address may. */
const withServer = (page: React.ReactElement) => (needsServer() ? <OnlyWithServer /> : page)

const AppRoutes: React.FC = () => (
  <>
    <PageNotices>
      <NewDeviceNotice />
      <TakenOverNotice />
      <ImportNotice />
      <DamagedPhotosNotice />
      <PhoneQuestions />
      <OwnerQuestions />
      <NewVersion />
      <UpdateNotice />
    </PageNotices>
    <PageBoundary>
      <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/" element={<ProjectIndex key="projects" />} />
          <Route path="/archive" element={<ProjectIndex key="archive" archiveMode />} />
          <Route path="/projects/:id" element={<ProjectWorkspace />} />
          <Route path="/library" element={<Library />} />
          <Route path="/share" element={<Share />} />
          <Route path="/trash" element={withServer(<Trash />)} />
          <Route path="/this-phone" element={<ThisPhone />} />
          <Route path="/similar" element={withServer(<Similar />)} />
          <Route path="/sort-out" element={withServer(<SortOut />)} />
          <Route path="/people" element={withServer(<People />)} />
          <Route path="/people/:subjectId" element={withServer(<Person />)} />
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
  </>
)

/** A data router lets an editor hold a navigation, including Back, until its draft is safe. */
function AppRouter() {
  const [router, setRouter] = useState<ReturnType<typeof createBrowserRouter>>()
  useLayoutEffect(() => {
    const browser = createBrowserRouter([{ path: '*', Component: AppRoutes }])
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the router listens to history and needs a matching dispose, including in StrictMode
    setRouter(browser)
    return () => browser.dispose()
  }, [])
  return router ? <RouterProvider router={router} /> : null
}

const ProtectedApp: React.FC = () => {
  const { user, initializing, waitsFor } = useAuth()

  if (initializing) {
    if (waitsFor) return <StartWaits for={waitsFor} />
    return <Splash>{needsServer() ? null : <LibrarySwitch atLogin />}</Splash>
  }

  if (!user) {
    return <AuthGate />
  }

  if (user.second_factor_missing) {
    return <SecondFactorGate />
  }

  return (
    <>
      <AppRouter />
      <ImportStatus />
      <CardStatus />
      <OfflineNotice />
      {isNative() ? <DownloadNotice key={user.id} /> : null}
      <MobileDataQuestion />
      <LibraryUpdates />
      <PwaInstallPrompt />
    </>
  )
}

export default function App() {
  const [client] = useState(createQueryClient)

  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <ProtectedApp />
      </AuthProvider>
    </QueryClientProvider>
  )
}
