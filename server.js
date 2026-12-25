import { createApp } from './server/app.js'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'

const directory = process.env.DATA_DIR || './data'
mkdirSync(directory, { recursive: true })
const filename = resolve(directory, 'folio.db')
const { app, db } = createApp(filename)
const port = Number(process.env.PORT || 3000)
const server = app.listen(port, process.env.HOST || '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + port
  console.log('Folio listening on port ' + port)
  if (!process.env.HOST || process.env.HOST === '127.0.0.1') {
    console.log('Local URL: ' + url + '\nSQLite: ' + filename)
    if (process.argv.includes('--open') && process.platform === 'win32') {
      const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {windowsHide:true, stdio:'ignore'})
      browser.on('error', () => console.log('Open the local URL above in a browser.'))
      browser.unref()
    }
  }
})
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => db.close()))
}
