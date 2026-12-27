import { requireBase } from './base'
import { errorFrom, request } from './request'
import { t } from '../i18n'
import { withPermission } from '../mobileData'

/** Music that the user has uploaded for films. */
export type Sound = {
  id: string
  title: string
  artist: string | null
  seconds: number
  size_bytes: number
  created_at: string
}

const PATH = '/v1/sounds'

/** What the server can read. Phones only show files of these types. */
export const SOUND_FILES = 'audio/*,.mp3,.m4a,.aac,.flac,.ogg,.opus,.wav'

export const soundUrl = (id: string) => requireBase(`${PATH}/${id}/file`)

export const fetchSounds = () => request<Sound[]>(PATH)

export const deleteSound = (id: string) => request<void>(`${PATH}/${id}`, { method: 'DELETE' })

/** The same file again gives the music that is already there. */
export function sendSound(file: File, onProgress: (part: number) => void): Promise<Sound> {
  const send = () =>
    new Promise<Sound>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', requireBase(`${PATH}?name=${encodeURIComponent(file.name)}`))
      xhr.withCredentials = true
      xhr.setRequestHeader('Content-Type', 'application/octet-stream')
      xhr.upload.onprogress = ({ loaded }) => onProgress(file.size ? loaded / file.size : 1)
      xhr.onerror = () =>
        reject(new Error(t('The music could not be sent. Is the server reachable?')))
      xhr.onload = async () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText) as Sound)
        else reject(await errorFrom(new Response(xhr.responseText, { status: xhr.status })))
      }
      xhr.send(file)
    })
  return withPermission(file.size, PATH, send)
}
