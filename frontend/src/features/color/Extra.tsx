import { ChevronRightIcon } from '../workspace/components/icons'

/** What is needed rarely, closed at first. */
export function Extra({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-card border border-border px-3">
      <summary className="flex min-h-control cursor-pointer list-none items-center gap-2 text-body font-semibold">
        <ChevronRightIcon
          className="h-4 w-4 transition-transform group-open:rotate-90"
          aria-hidden="true"
        />
        {title}
      </summary>
      <div className="space-y-3 pb-3 text-body">{children}</div>
    </details>
  )
}
