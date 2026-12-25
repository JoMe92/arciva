import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { onNewSharedPhotos } from './sharedPhotos'

/** Opens the import as soon as somebody shares photos with the app for phones. */
export default function SharedIntoApp() {
  const navigate = useNavigate()
  useEffect(
    // With a new key, a page that is already open loads the photos again.
    () => onNewSharedPhotos(() => navigate('/share', { state: { shared: Date.now() } })),
    [navigate]
  )
  return null
}
