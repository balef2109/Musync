import path from 'node:path'
import { openCompose } from './compose.ts'

export type Config = {
  musicDir: string
  /** Holds a folder for each person who has their own music. It may not exist. */
  peopleDir: string
  /** A text file the owner can place here, with a code in it, to reset a forgotten password. */
  resetFile: string
  dataDir: string
  webDir: string
  port: number
  host: string
  scanMinutes: number
  /** An open compose.yaml, so the owner can change the music folder from the app. */
  composeHandle: number | null
}

export function readConfig(env = process.env): Config {
  const root = path.resolve(import.meta.dirname, '../..')
  const number = (value: string | undefined, fallback: number) => {
    const parsed = Number(value)
    return value && Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
  }
  return {
    musicDir: path.resolve(env.MUSYNC_MUSIC_DIR || path.join(root, 'music')),
    peopleDir: path.resolve(env.MUSYNC_PEOPLE_DIR || path.join(root, 'people')),
    resetFile: path.resolve(env.MUSYNC_RESET_FILE || path.join(root, 'reset-code.txt')),
    dataDir: path.resolve(env.MUSYNC_DATA_DIR || path.join(root, 'data')),
    webDir: path.resolve(env.MUSYNC_WEB_DIR || path.join(root, 'dist')),
    port: number(env.MUSYNC_PORT, 3737),
    host: env.MUSYNC_HOST || '0.0.0.0',
    scanMinutes: number(env.MUSYNC_SCAN_MINUTES, 60),
    composeHandle: env.MUSYNC_COMPOSE_HANDLE ? Number(env.MUSYNC_COMPOSE_HANDLE) : openCompose(env.MUSYNC_COMPOSE_FILE),
  }
}
