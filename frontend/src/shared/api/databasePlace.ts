import { request } from './request'

/** The folder of the database, which only the desktop application can move. */
export type DatabasePlace = {
  /** False if whoever set up the server decides about it. */
  available: boolean
  folder: string | null
  /** Where the next start moves it. */
  next_folder: string | null
  /** Why the last start could not move it. */
  problem: string | null
}

export const fetchDatabasePlace = () => request<DatabasePlace>('/v1/database-place')

/** Null leaves it where it is. */
export const chooseDatabasePlace = (folder: string | null) =>
  request<DatabasePlace>('/v1/database-place', {
    method: 'PUT',
    body: JSON.stringify({ folder }),
  })
