// The pages of the website, in the order of the menu. The texts are the Markdown files in docs/.
export const SECTIONS = [
  {
    title: 'Start here',
    pages: [
      { source: 'user-guide/overview.md', path: 'guide/overview/', nav: 'What Arciva can do' },
      { source: 'user-guide/README.md', path: 'guide/', nav: 'First steps' },
      { source: 'desktop.md', path: 'desktop/', nav: 'Desktop application' },
      { source: 'installation.md', path: 'installation/', nav: 'Installation on a server' },
      { source: 'ai-setup.md', path: 'ai-setup/', nav: 'Set up the AI' },
      { source: 'configuration.md', path: 'configuration/', nav: 'Configuration' },
    ],
  },
  {
    title: 'Using Arciva',
    pages: [
      { source: 'user-guide/projects.md', path: 'guide/projects/', nav: 'Projects' },
      { source: 'user-guide/importing.md', path: 'guide/importing/', nav: 'Importing photos' },
      { source: 'user-guide/switching.md', path: 'guide/switching/', nav: 'Switching from another app' },
      { source: 'user-guide/library.md', path: 'guide/library/', nav: 'Library and trash' },
      { source: 'user-guide/choosing.md', path: 'guide/choosing/', nav: 'Viewing and choosing' },
      { source: 'user-guide/editing.md', path: 'guide/editing/', nav: 'Editing' },
      { source: 'user-guide/raw.md', path: 'guide/raw/', nav: 'RAW photos' },
      { source: 'user-guide/film.md', path: 'guide/film/', nav: 'Analog photography' },
      { source: 'user-guide/color-profiles.md', path: 'guide/color-profiles/', nav: 'Color charts and LUTs' },
      { source: 'user-guide/suggestions.md', path: 'guide/suggestions/', nav: 'Suggestions and AI' },
      { source: 'user-guide/exporting.md', path: 'guide/exporting/', nav: 'Exporting' },
      { source: 'user-guide/phone.md', path: 'guide/phone/', nav: 'On the phone' },
      { source: 'user-guide/devices.md', path: 'guide/devices/', nav: 'Several devices' },
    ],
  },
  {
    title: 'Help',
    pages: [
      { source: 'user-guide/shortcuts.md', path: 'guide/shortcuts/', nav: 'Keyboard shortcuts' },
      { source: 'user-guide/faq.md', path: 'guide/faq/', nav: 'Questions and problems' },
      { source: 'self-hosting.md', path: 'operations/', nav: 'Running a server' },
      { source: 'backup.md', path: 'backup/', nav: 'Backup and taking over' },
      { source: 'public-server.md', path: 'public-server/', nav: 'A server on the internet' },
      { source: 'gallery-host.md', path: 'gallery-host/', nav: 'Gallery host' },
      { source: 'helpers.md', path: 'helpers/', nav: 'Several computers in detail' },
      { source: 'network-storage.md', path: 'network-storage/', nav: 'Originals on a NAS' },
      { source: 'home-storage.md', path: 'home-storage/', nav: 'Arciva online, originals at home' },
    ],
  },
]

export const PAGES = SECTIONS.flatMap((section) => section.pages)
