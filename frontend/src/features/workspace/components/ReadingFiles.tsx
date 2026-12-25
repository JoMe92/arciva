export type Reading =
  | { by: 'page'; found: number; folder: string }
  /** The browser reads the folder and does not say how far it is. */
  | { by: 'browser' }

/** Shows that a folder is being read, which can take minutes with thousands of photos. */
export default function ReadingFiles({ reading }: { reading: Reading }) {
  const byPage = reading.by === 'page'
  return (
    <div className="flex min-h-48 flex-col items-center justify-center gap-2 py-4 text-center">
      <p role="status" className="text-headline">
        {byPage ? 'Reading the folder…' : 'Waiting for the browser…'}
      </p>
      <div
        role="progressbar"
        aria-label="Reading the folder"
        className="progress-unknown my-1 w-full max-w-xs"
      />
      {byPage ? (
        <>
          <p className="text-title2 tabular-nums">
            {reading.found.toLocaleString('en')} {reading.found === 1 ? 'file' : 'files'} found
          </p>
          <p className="h-5 w-full truncate text-footnote text-text-muted">{reading.folder}</p>
          <p className="text-footnote text-text-muted">
            Nothing is imported yet. Next, you see all folders and choose what you want.
          </p>
        </>
      ) : (
        <div className="max-w-md space-y-2 text-footnote text-text-muted">
          <p>
            Once you have chosen a folder, the browser looks at every file in it. With thousands of
            photos, this can take a minute or more.
          </p>
          <p>
            It then asks whether to upload the files. Agree to it: Arciva still shows you all
            folders first, and nothing is imported before you say so.
          </p>
          <p>Quicker, and without that question: drop the folder onto this window.</p>
        </div>
      )}
    </div>
  )
}
