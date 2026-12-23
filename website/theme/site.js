const base = document.currentScript.dataset.base

document.querySelector('[data-theme-switch]').addEventListener('click', () => {
  const root = document.documentElement
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
  try {
    localStorage.setItem('theme', root.dataset.theme)
  } catch {
    // Without storage, the choice lasts for this page.
  }
})

const closeOnBackdrop = (dialog) =>
  dialog.addEventListener('click', (event) => event.target === dialog && dialog.close())

const zoom = document.querySelector('dialog.zoom')
closeOnBackdrop(zoom)
document.querySelectorAll('[data-zoom]').forEach((link) =>
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    const picture = zoom.querySelector('img')
    picture.src = link.href
    picture.alt = link.querySelector('img').alt
    zoom.showModal()
  })
)

const search = document.querySelector('dialog.search')
const field = search.querySelector('input')
const list = search.querySelector('ol')
const state = search.querySelector('.search-state')
closeOnBackdrop(search)
let entries

async function openSearch() {
  if (search.open) return
  search.showModal()
  field.select()
  try {
    entries ??= await (await fetch(`${base}search.json`)).json()
  } catch {
    state.textContent = 'The search could not be loaded. Close it and try again.'
    return
  }
  show()
}

function find(words) {
  return entries
    .map((entry) => {
      const title = entry.title.toLowerCase()
      const page = entry.page.toLowerCase()
      const text = entry.text.toLowerCase()
      let points = 0
      for (const word of words) {
        const found = (title.includes(word) ? 10 : 0) + (page.includes(word) ? 4 : 0) + (text.includes(word) ? 1 : 0)
        if (!found) return null
        points += found
      }
      return { entry, points }
    })
    .filter(Boolean)
    .sort((a, b) => b.points - a.points)
    .slice(0, 12)
}

/** Text with the words marked, without treating any of it as HTML. */
function marked(text, words) {
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return text.split(pattern).map((part, index) => {
    if (index % 2 === 0) return part
    const mark = document.createElement('mark')
    mark.textContent = part
    return mark
  })
}

function show() {
  const words = field.value.toLowerCase().split(/\s+/).filter(Boolean)
  list.replaceChildren()
  state.textContent = ''
  if (!entries || !words.length) return
  const results = find(words)
  if (!results.length) state.textContent = 'Nothing found. Try another or a shorter word.'
  for (const { entry } of results) {
    const link = document.createElement('a')
    link.href = base + entry.url
    link.append(...marked(entry.title, words))
    const place = Math.max(0, entry.text.toLowerCase().indexOf(words[0]) - 40)
    const small = document.createElement('small')
    const from = entry.title === entry.page ? '' : `${entry.page}: `
    small.append(from, ...marked((place ? '…' : '') + entry.text.slice(place, place + 130), words))
    link.append(small)
    link.addEventListener('click', () => search.close())
    const item = document.createElement('li')
    item.append(link)
    list.append(item)
  }
}

field.addEventListener('input', show)
search.querySelector('form').addEventListener('submit', (event) => {
  // Enter opens the first result, the button closes the search.
  if (event.submitter && document.activeElement !== field) return
  event.preventDefault()
  list.querySelector('a')?.click()
})
document.querySelector('[data-search]').addEventListener('click', openSearch)
document.addEventListener('keydown', (event) => {
  const typing = event.target.closest?.('input, textarea')
  if ((event.key === '/' && !typing) || (event.key === 'k' && (event.ctrlKey || event.metaKey))) {
    event.preventDefault()
    openSearch()
  }
})
