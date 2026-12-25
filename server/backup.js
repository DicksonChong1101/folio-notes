import { DatabaseSync, backup } from 'node:sqlite'
import { resolve, join } from 'node:path'
import { existsSync, mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

const root = resolve(process.env.DATA_DIR || './data')
const source = join(root, 'folio.db')
if (!existsSync(source)) throw new Error('No Folio database at ' + source)
const folder = join(root, 'backups')
mkdirSync(folder, {recursive:true})
const destination = join(folder, 'folio-' + new Date().toISOString().replaceAll(':','-') + '-' + randomUUID().slice(0,8) + '.db')
const db = new DatabaseSync(source, {readOnly:true})
try {
  await backup(db, destination)
  const copy = new DatabaseSync(destination, {readOnly:true})
  try {
    if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('Backup verification failed')
    console.log('Verified SQLite backup: ' + destination)
  } finally { copy.close() }
} finally { db.close() }
