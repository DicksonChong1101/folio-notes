import {fitsNote} from './content.js'
import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { samples } from './seed.js'

export function createApp(filename) {
  const db = new DatabaseSync(filename)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;')
  db.exec('CREATE TABLE IF NOT EXISTS notes (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, title TEXT NOT NULL, ' +
    'content TEXT NOT NULL, tag TEXT NOT NULL, pinned INTEGER NOT NULL, cover INTEGER NOT NULL, ' +
    'created INTEGER NOT NULL, updated INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS by_owner ON notes(owner,pinned DESC,updated DESC)')
  const columns = 'id,title,content,tag,pinned,cover,created,updated'
  const add = db.prepare('INSERT INTO notes(owner,title,content,tag,pinned,cover,created,updated) VALUES(?,?,?,?,?,?,?,?) RETURNING ' + columns)
  const list = db.prepare('SELECT ' + columns + ' FROM notes WHERE owner=? ORDER BY pinned DESC,updated DESC,id DESC')
  const find = db.prepare('SELECT ' + columns + ' FROM notes WHERE owner=? AND id=?')
  const update = db.prepare('UPDATE notes SET title=?,content=?,tag=?,pinned=?,cover=?,updated=? WHERE owner=? AND id=? RETURNING ' + columns)
  const remove = db.prepare('DELETE FROM notes WHERE owner=? AND id=?')
  const app = express()
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1)
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
    strictTransportSecurity: process.env.NODE_ENV === 'production' }))
  app.get('/health', (_, res) => res.json({ ok: true }))
  app.use('/api', rateLimit({ windowMs: 60000, limit: 120, standardHeaders: true,
    message: { error: 'Too many requests. Try again in a minute.' } }))
  app.use('/api', express.json({ limit: '2mb' }), (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (req.get('Sec-Fetch-Site') === 'cross-site') return res.status(403).json({ error: 'Cross-site request blocked.' })
    const cookie = req.headers.cookie?.match(/(?:^|;\s*)folio=([a-f0-9-]{36})(?:;|$)/)?.[1]
    req.owner = cookie || randomUUID()
    if (!cookie) {
      if (req.method !== 'GET' || req.path !== '/notes') return res.status(401).json({ error: 'Enable cookies and reload your notes.' })
      res.cookie('folio', req.owner, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 90 * 86400000 })
      if (process.env.SEED !== '0') {
        const now = Date.now()
        samples.forEach((sample, i) => {
          const date = now - [0, 1800000, 3600000, 86400000, 172800000, 345600000, 518400000][i]
          add.run(req.owner, ...sample, date, date)
        })
      }
    }
    next()
  })
  const missing = res => res.status(404).json({ error: 'Note not found. Refresh your list.' })
  app.param('id', (req, res, next, id) => {
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) return missing(res)
    next()
  })
  app.get('/api/notes', (req, res) => res.json(list.all(req.owner)))
  app.get('/api/notes/:id', (req, res) => {
    const row = find.get(req.owner, req.params.id)
    return row ? res.json(row) : missing(res)
  })
  function save(req, res) {
    const {title, content, tag = '', pinned = 0, cover = 0} = req.body || {}
    if (typeof title !== 'string' || !title.trim() || title.length > 120 ||
        typeof content !== 'string' || !content.trim() || !fitsNote(content) ||
        typeof tag !== 'string' || !/^[\p{L}\p{N} _-]{0,24}$/u.test(tag) ||
        ![0, 1].includes(pinned) || ![0, 1].includes(cover)) {
      return res.status(400).json({ error: 'Enter a title, note text and a valid optional tag.' })
    }
    const fields = [title.trim(), content, tag.trim(), pinned, cover]
    const now = Date.now()
    if (req.method === 'POST') {
      if (db.prepare('SELECT COUNT(*) AS n FROM notes WHERE owner=?').get(req.owner).n >= 200)
        return res.status(409).json({ error: 'This demo allows 200 notes. Delete one to continue.' })
      return res.status(201).json(add.get(req.owner, ...fields, now, now))
    }
    const row = update.get(...fields, now, req.owner, req.params.id)
    return row ? res.json(row) : missing(res)
  }
  app.post('/api/notes', save)
  app.put('/api/notes/:id', save)
  app.delete('/api/notes/:id', (req, res) => {
    if (!remove.run(req.owner, req.params.id).changes) return missing(res)
    res.sendStatus(204)
  })
  app.use('/api', (_, res) => missing(res))
  app.use(express.static('dist'))
  app.use((err, req, res, next) => {
    if (err.status === 413) return res.status(413).json({ error: 'Request too large.' })
    if (err.status === 400) return res.status(400).json({ error: 'Invalid JSON.' })
    console.error(err.message)
    res.status(500).json({ error: 'Unable to complete the request. Please try again.' })
  })
  return { app, db }
}
