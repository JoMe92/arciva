/** How much of an import is done. The text beside it says the numbers. */
export default function ImportBar({ percent, label }: { percent: number; label: string }) {
  return <progress aria-label={label} max={100} value={percent} />
}
