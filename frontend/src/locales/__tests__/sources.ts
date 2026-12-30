import { sourceFiles } from '../../shared/__tests__/sourceFiles'
import ts from 'typescript'

/** All sources of the interface, by their path below `src`. */
export const SOURCES: Record<string, string> = Object.fromEntries(
  Object.entries(
    sourceFiles(
      import.meta.glob(
        [
          '/src/**/*.{ts,tsx}',
          '!/src/**/__tests__/**',
          '!/src/**/*.test.*',
          '!/src/locales/**',
          '!/src/shared/i18n.ts',
          // The gallery of the elements is for developers only.
          '!/src/design-system/**',
        ],
        { query: '?raw' }
      )
    )
  ).map(([path, text]) => [path.replace('/src/', ''), text])
)

const parse = (path: string) =>
  ts.createSourceFile(
    path,
    SOURCES[path],
    ts.ScriptTarget.Latest,
    true,
    path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  )

/** Where the texts are in the calls of `shared/i18n.ts`, also under another name. */
const ARGUMENTS: Record<string, number[]> = {
  t: [0],
  say: [0],
  rich: [0],
  count: [1, 2],
  countOf: [1, 2],
}

/** What `t` and its relatives are asked for in a file. */
export function textsOf(path: string): string[] {
  return usedIn(parse(path))
}

/** Keep the results, so each tree can be discarded before parsing the next file. */
export function checkTexts(path: string) {
  const file = parse(path)
  return { path, used: usedIn(file), forgotten: forgottenIn(file) }
}

function usedIn(file: ts.SourceFile): string[] {
  const found: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      for (const index of ARGUMENTS[node.expression.text] ?? []) {
        const text = node.arguments[index]
        if (text && ts.isStringLiteralLike(text)) {
          const context = index === 0 ? node.arguments[2] : undefined
          const suffix = context && ts.isStringLiteralLike(context) ? ` ¦ ${context.text}` : ''
          found.push(text.text + suffix)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

/** Attributes that somebody sees or hears. */
const SEEN = new Set(['title', 'aria-label', 'placeholder', 'alt', 'label', 'subtitle', 'hint'])
const WORD = /\p{L}{2}/u

/** Texts between tags and in attributes that do not pass through `t`. */
function forgottenIn(file: ts.SourceFile): string[] {
  const found: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node) && WORD.test(node.text)) found.push(node.text.trim())
    if (
      ts.isJsxAttribute(node) &&
      SEEN.has(node.name.getText()) &&
      node.initializer &&
      ts.isStringLiteral(node.initializer) &&
      WORD.test(node.initializer.text)
    )
      found.push(node.initializer.text)
    // Commands and paths are the same in every language.
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === 'code') return
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}
