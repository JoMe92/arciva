/** The user guide, built from docs/user-guide. */
export const HELP_URL = 'https://jome92.github.io/arciva/'
/** What is only for the owner of a server is not on the website. */
const DOCS = 'https://github.com/JoMe92/arciva/blob/main/docs/'

/** Every page that the interface leads to, for `HelpLink`. */
export const GUIDES = {
  aiSetup: `${HELP_URL}ai-setup/`,
  forgottenPassword: `${DOCS}self-hosting.md#accounts-and-passwords`,
  galleryHost: `${DOCS}gallery-host.md`,
  galleryHostBuild: `${DOCS}gallery-host.md#publish-your-own-build`,
  homeStorage: `${DOCS}home-storage.md`,
  updateDesktop: `${DOCS}desktop.md#update-and-remove`,
  updateServer: `${DOCS}self-hosting.md#update`,
  openFolders: `${DOCS}desktop.md#folders-that-others-can-open`,
}
export type Guide = keyof typeof GUIDES

// The website need not know the address of the server the user came from.
export const openHelp = () => void window.open(HELP_URL, '_blank', 'noopener,noreferrer')
