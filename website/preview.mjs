// Shows website/dist at http://localhost:4400, like GitHub Pages does.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist')
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' }
const PORT = Number(process.env.PORT) || 4400

http
  .createServer((request, response) => {
    let file = path.join(DIST, path.normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)))
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html')
    const found = file.startsWith(DIST) && fs.existsSync(file)
    if (!found) file = path.join(DIST, '404.html')
    response.writeHead(found ? 200 : 404, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
    fs.createReadStream(file).pipe(response)
  })
  .listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`))
