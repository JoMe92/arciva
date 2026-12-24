/** In place of a photo whose picture is not there yet. Quiet, so that nobody takes it for one. */
export default function PendingPhoto({ name, large = false }: { name: string; large?: boolean }) {
  return (
    <span
      role="img"
      aria-label={`${name}, no picture yet`}
      className={`flex h-full w-full items-center justify-center ${large ? '' : 'bg-surface-muted'}`}
    >
      {large ? (
        <span className="rounded-full bg-photo-control px-4 py-2 text-footnote text-on-photo">
          The picture of this photo is being prepared.
        </span>
      ) : null}
    </span>
  )
}
