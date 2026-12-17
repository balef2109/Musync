import { createApp } from './app.ts'
import { readConfig } from './config.ts'

const config = readConfig()
const { app, scanner } = await createApp(config)
await app.listen({ port: config.port, host: config.host })
app.log.info(`Musync is using the music in ${config.musicDir}`)

void scanner.scan()
const timer = config.scanMinutes > 0 ? setInterval(() => void scanner.scan(), config.scanMinutes * 60 * 1000) : undefined

let closing = false
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (closing) process.exit(1)
    closing = true
    clearInterval(timer)
    void app.close().then(() => process.exit(0))
  })
}
