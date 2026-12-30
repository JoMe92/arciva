const assert = require('node:assert/strict')
const { test } = require('node:test')
const { inventory } = require('./inventory')

test('identifies entry points by source location without treating them as passed tests', () => {
  const source = `const ui = <Route path="/library" element={
    <ConfirmDialog onClose={close}>
      <button onClick={choose} onKeyDown={keys}>Choose</button>
      <div role="dialog" />
      <Link to="/trash">Trash</Link>
      <p>Text</p>
    </ConfirmDialog>
  } />
  useShortcuts(actions)
  window.addEventListener('keydown', keys)`
  const sites = inventory('example.tsx', source)
  assert.deepEqual(
    sites.map(({ line, kind, name }) => [line, kind, name]),
    [
      [1, 'route', '/library'],
      [2, 'surface', 'ConfirmDialog'],
      [3, 'control', 'button'],
      [4, 'surface', 'div'],
      [5, 'control', 'Link'],
      [9, 'keys', 'useShortcuts'],
      [10, 'listener', 'keydown'],
    ]
  )
  assert.deepEqual(sites[2].events, ['onClick', 'onKeyDown'])
})
