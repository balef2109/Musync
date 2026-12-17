import { setPriority } from 'node:os'
import { parentPort } from 'node:worker_threads'
import { readSamples } from './audio.ts'
import { measure } from './measure.ts'

// On Linux this lowers only this thread; elsewhere it would slow down the whole server.
if (process.platform === 'linux') try { setPriority(0, 15) } catch { /* Not allowed here; carry on at normal priority. */ }

parentPort!.on('message', async ({ id, file, duration }: { id: string; file: string; duration: number }) => {
  try {
    parentPort!.postMessage({ id, result: measure(await readSamples(file, duration)) })
  } catch (error) {
    parentPort!.postMessage({ id, error: error instanceof Error ? error.message : String(error), code: (error as NodeJS.ErrnoException)?.code })
  }
})
