/**
 * In place of a page or list that is on its way, and whose shape nobody knows yet: one sentence
 * in the middle of the free room. Where the shape is known, grey shapes of it are better.
 */
export default function Loading({ children }: { children: string }) {
  return (
    <p role="status" className="m-auto p-6 text-center text-body text-text-muted">
      {children}
    </p>
  )
}
