const MARK = `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--stone-trail-mark-surface)" stroke="var(--stone-trail-mark-stroke)" stroke-width="1.2"/><ellipse cx="7.5" cy="16.2" rx="4.5" ry="3.4" fill="var(--stone-trail-mark-dot-large)"/><ellipse cx="13" cy="11.4" rx="3.6" ry="2.8" fill="var(--stone-trail-mark-dot-medium)"/><ellipse cx="17.8" cy="7.2" rx="3" ry="2.3" fill="var(--stone-trail-mark-dot-small)"/></svg>`

const icon = (path) =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`
const SEARCH = icon('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>')
const MENU = icon('<path d="M4 7h16M4 12h16M4 17h16"/>')
const THEME = icon('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17Z" fill="currentColor"/>')

const text = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

function frame({ base, title, description, body, className, repository }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${text(title)}</title>
<meta name="description" content="${text(description)}">
<meta property="og:title" content="${text(title)}">
<meta property="og:description" content="${text(description)}">
<link rel="icon" href="${base}icon.png">
<script>try{var t=localStorage.getItem('theme')}catch(e){}document.documentElement.dataset.theme=t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')</script>
<link rel="stylesheet" href="${base}style.css">
<script src="${base}site.js" data-base="${base}" defer></script>
</head>
<body class="${className}">
<a class="skip" href="#content">Skip to the content</a>
<header class="top">
  <a class="brand" href="${base}">${MARK}<span>Arciva</span></a>
  <button class="search-open" type="button" data-search>${SEARCH}<span>Search</span><kbd>/</kbd></button>
  <nav class="top-links" aria-label="Main">
    <a href="${base}guide/">Guide</a>
    <a href="${base}installation/">Installation</a>
    <a href="${repository}" rel="noopener">GitHub</a>
  </nav>
  <button class="icon-button" type="button" data-theme-switch aria-label="Switch between light and dark">${THEME}</button>
</header>
${body}
<dialog class="search" aria-label="Search">
  <form method="dialog"><label>${SEARCH}<input type="search" placeholder="Search the guide" aria-label="Search the guide" autocomplete="off"></label><button type="submit">Close</button></form>
  <p class="search-state" role="status"></p>
  <ol></ol>
</dialog>
<dialog class="zoom" aria-label="Picture"><form method="dialog"><button type="submit">Close</button></form><img alt=""></dialog>
</body>
</html>
`
}

const menu = ({ base, sections, page }) =>
  sections
    .map(
      (section) =>
        `<p>${section.title}</p><ul>${section.pages
          .map(
            (entry) =>
              `<li><a href="${base}${entry.path}"${entry === page ? ' aria-current="page"' : ''}>${entry.nav}</a></li>`
          )
          .join('')}</ul>`
    )
    .join('')

export function layout({ base, version, sections, repository, page, content, description, previous, next, edit }) {
  const parts = content.headings.filter((heading) => heading.depth === 2)
  // Beside the text on wide screens, behind a button on narrow ones.
  const pages = menu({ base, sections, page })
  const body = `<div class="page">
  <nav class="side" aria-label="Pages">${pages}</nav>
  <details class="menu"><summary>${MENU}<span>${page.nav}</span></summary><nav aria-label="Pages">${pages}</nav></details>
  <main id="content"><article>${content.html}</article>
    ${
      previous || next
        ? `<nav class="turn" aria-label="Next pages">${previous ? `<a href="${base}${previous.path}"><small>Previous</small>${previous.nav}</a>` : '<span></span>'}${next ? `<a class="next" href="${base}${next.path}"><small>Next</small>${next.nav}</a>` : ''}</nav>`
        : ''
    }
    <footer>${edit ? `<a href="${edit}" rel="noopener">Improve this page</a> · ` : ''}Describes Arciva ${version}</footer>
  </main>
  ${parts.length > 1 ? `<aside aria-label="On this page"><p>On this page</p><ul>${parts.map((h) => `<li><a href="#${h.id}">${text(h.text)}</a></li>`).join('')}</ul></aside>` : ''}
</div>`
  return frame({ base, repository, title: `${content.headings[0]?.text ?? page.nav} · Arciva`, description, body, className: 'guide' })
}

export function home({ base, version, repository, shot }) {
  const picture = (name, alt, eager) => {
    const { src, width, height } = shot(name)
    return `<img src="${src}" width="${width}" height="${height}" alt="${alt}"${eager ? '' : ' loading="lazy"'} decoding="async">`
  }
  const row = (name, alt, title, body, link, label) => `<section class="feature">
    <div><h2>${title}</h2><p>${body}</p><a href="${base}${link}">${label}</a></div>
    ${picture(name, alt)}
  </section>`
  const body = `<main id="content" class="home">
  <section class="hero">
    <h1>Your photo projects on Android, desktop and the web</h1>
    <p>Choose, edit and export photos on your Android phone without an account. Connect to your own server to use one library across devices.</p>
    <p class="actions"><a class="button" href="${base}desktop/">Install on this computer</a><a class="button quiet" href="${base}guide/phone/#use-it-on-this-phone">Start on Android</a><a class="button quiet" href="${base}installation/">Install on a server</a><a class="button quiet" href="${base}guide/overview/">See what it can do</a></p>
    ${picture('project-grid', 'A project with photos from Iceland in Arciva', true)}
  </section>
  ${row('projects', 'The start page with five projects', 'Projects are the heart of it', 'A trip, a client, a day: each gets a project. The same photo can be in several projects with its own edits in each, and is stored only once.', 'guide/projects/', 'How projects work')}
  ${row('compare', 'Two photos side by side', 'Find the best shot', 'Rate with one key, compare up to four photos at the same zoom, and let Arciva group the shots that look alike.', 'guide/choosing/', 'Viewing and choosing')}
  ${row('edit-exposure', 'The editing tools beside a photo', 'Edit without risk', 'Exposure, curves, colour, crop, grain and your own looks. The image in the original never changes, and every step can be undone.', 'guide/editing/', 'All editing tools')}
  ${row('film-photo', 'A developed scan of a negative with the profiles beside it', 'Bring your film along', 'Turn scans of negatives into photos: Arciva inverts them, finds the picture, and keeps camera and film with it.', 'guide/film/', 'Analog photography')}
  ${row('auto', 'The menu of the automatic corrections', 'Suggestions you can overrule', 'Arciva looks at each photo and suggests exposure, white balance and a straight horizon. You keep, change or undo them. Choose Claude Code or OpenAI Codex as your assistant to do whole tasks with your own plan.', 'guide/suggestions/', 'Suggestions and AI')}
  ${row('book', 'A photo book with its pages', 'Make something of it', 'Collages, photo books, films and prints. Or share a gallery by link, and let friends and clients choose their photos.', 'guide/exporting/', 'Export and share')}
  <section class="phones">
    <div><h2>Your library on the go</h2><p>Use the Android app or open your server in a mobile browser. Swipe through photos, edit with your thumb, and share from the gallery straight into a project.</p><a href="${base}guide/phone/">Arciva on the phone</a></div>
    ${picture('phone-grid', 'A project on a phone')}${picture('phone-edit', 'Editing on a phone')}
  </section>
  <footer>Arciva ${version} is an alpha release under the MIT licence. Photos: <a href="${repository}/blob/main/docs/user-guide/images/README.md" rel="noopener">StockSnap</a>. <a href="${repository}" rel="noopener">Source code</a> · <a href="${repository}/issues" rel="noopener">Report a problem</a></footer>
</main>`
  return frame({ base, repository, title: 'Arciva: photo projects on Android, desktop and the web', description: 'Organise and edit photos on Android or host a shared library on your own computer.', body, className: 'start' })
}
