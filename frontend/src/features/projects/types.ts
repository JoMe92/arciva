/**
 * Defines the core data structure for a project. Each project has
 * identifiers and optional metadata such as tags and a representative
 * image. The aspect property controls the default aspect ratio of
 * thumbnails and placeholders.
 */
export type Project = {
  id: string
  title: string
  client: string
  blurb?: string
  note?: string | null
  aspect: 'portrait' | 'landscape' | 'square'
  image?: string | null
  previewImages?: ProjectPreviewImage[]
  tags?: string[]
  archived?: boolean
  assetCount?: number
  /** Without a connection: `assetCount` is only what this phone has. */
  serverMissing?: boolean
  createdAt?: string
  updatedAt?: string
  source?: 'static' | 'api'
}

export type ProjectPreviewImage = {
  assetId?: string
  onPhone?: boolean
  url: string
  /** The same photo in all sizes, for the browser to choose from. */
  srcSet?: string
  order: number
  width?: number | null
  height?: number | null
}
