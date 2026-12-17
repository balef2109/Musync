import { chownSync, mkdirSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { openCompose } from './compose.ts'

// Where compose.yaml connects the NAS profiles.
process.env.MUSYNC_PEOPLE_DIR ||= '/people'

// Containers start as root. Hand the data folder to the chosen NAS user, then become that user for good.
if (process.getuid?.() === 0) {
  const uid = Number(process.env.PUID || 1000)
  const gid = Number(process.env.PGID || 1000)
  if (!Number.isInteger(uid) || !Number.isInteger(gid) || uid < 1 || gid < 1) throw new Error('PUID and PGID must be the numbers of a NAS user other than root.')
  const dataDir = process.env.MUSYNC_DATA_DIR || '/data'
  mkdirSync(dataDir, { recursive: true })
  for (const entry of ['.', ...readdirSync(dataDir, { recursive: true })]) chownSync(path.join(dataDir, String(entry)), uid, gid)
  // Opened now because the NAS user may not be allowed to change this file.
  const compose = openCompose(process.env.MUSYNC_COMPOSE_FILE)
  if (compose !== null) process.env.MUSYNC_COMPOSE_HANDLE = String(compose)
  process.setgroups!([gid])
  process.setgid!(gid)
  process.setuid!(uid)
}

await import('./index.ts')
