// An inventory of places to exercise, never a count of passed checks.
const fs = require('node:fs')
const path = require('node:path')
const frontend = path.resolve(__dirname, '../../frontend')
const ts = require(require.resolve('typescript', { paths: [frontend] }))

function inventory(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const sites = []
  function add(node, kind, name, events = []) {
    const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1
    sites.push({ file, line, kind, name, events })
  }
  function visit(node) {
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      const tag = node.tagName.getText(tree)
      const attributes = node.attributes.properties.filter(ts.isJsxAttribute)
      const literal = (name) => {
        const value = attributes.find(
          (attribute) => attribute.name.getText(tree) === name
        )?.initializer
        return value && ts.isStringLiteral(value) ? value.text : null
      }
      const events = attributes
        .map((attribute) => attribute.name.getText(tree))
        .filter((name) => /^on[A-Z]/.test(name))
      const role = literal('role')
      if (tag === 'Route') add(node, 'route', literal('path') ?? tag)
      else if (
        /^(dialog|alertdialog|menu)$/.test(role) ||
        /(Dialog|Modal|ModalShell|Menu|Sheet|Question|Popover|Viewer|Overlay)$/.test(tag)
      )
        add(node, 'surface', tag, events)
      else if (
        events.length ||
        /^(a|button|input|select|textarea|summary|Link|NavLink)$/.test(tag) ||
        /^(button|link|switch|tab|checkbox|radio|slider|separator|option|menuitem)$/.test(role)
      )
        add(node, 'control', role ?? tag, events)
    }
    if (ts.isCallExpression(node)) {
      const name = node.expression.getText(tree)
      if (/^use\w*(Shortcuts|Back)$/.test(name)) add(node, 'keys', name)
      if (
        name.endsWith('.addEventListener') &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0]) &&
        /^(key|pointer|touch|wheel|drop|drag)/.test(node.arguments[0].text)
      )
        add(node, 'listener', node.arguments[0].text)
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return sites
}

if (require.main === module) {
  const root = path.join(frontend, 'src')
  const files = fs
    .readdirSync(root, { recursive: true })
    .map((file) => file.split(path.sep).join('/'))
    .filter(
      (file) =>
        /\.tsx?$/.test(file) &&
        !/\.test\.|\.d\.ts$|(^|\/)(__tests__|design-system|test)\//.test(file)
    )
  for (const file of files.sort()) {
    const source = fs.readFileSync(path.join(root, file), 'utf8')
    for (const site of inventory(`frontend/src/${file}`, source)) console.log(JSON.stringify(site))
  }
}

module.exports = { inventory }
