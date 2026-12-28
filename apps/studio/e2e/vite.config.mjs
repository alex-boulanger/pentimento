// Serves the studio in a browser with the Tauri bridge replaced by e2e/tauri.ts.
// The dev server speaks the same stdin protocol as src-tauri to one `uv run python main.py` worker.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

const studio = fileURLToPath(new URL('..', import.meta.url))
const vision = fileURLToPath(new URL('../../vision', import.meta.url))

function visionWorker() {
  let worker
  let pending = Buffer.alloc(0)
  let wake = () => {}
  let queue = Promise.resolve()
  const read = size => new Promise(resolve => {
    wake = () => {
      if (pending.length < size) return
      const chunk = pending.subarray(0, size)
      pending = pending.subarray(size)
      resolve(Buffer.from(chunk))
    }
    wake()
  })
  const analyze = (settings, data) => {
    const reply = queue.then(async () => {
      worker.stdin.write(JSON.stringify({ ...JSON.parse(settings), size: data.length }) + '\n')
      worker.stdin.write(data)
      const length = (await read(4)).readInt32LE(0)
      return { ok: length > 0, body: await read(Math.abs(length)) }
    })
    queue = reply.then(() => {}, () => {})
    return reply
  }
  return {
    name: 'vision-worker',
    configureServer(server) {
      worker = spawn('uv', ['run', '--locked', 'python', 'main.py'], { cwd: vision, stdio: ['pipe', 'pipe', 'inherit'] })
      worker.stdout.on('data', chunk => { pending = Buffer.concat([pending, chunk]); wake() })
      server.httpServer?.on('close', () => worker.kill())
      server.middlewares.use('/__vision', (req, res) => {
        const chunks = []
        req.on('data', chunk => chunks.push(chunk))
        req.on('end', async () => {
          const { ok, body } = await analyze(String(req.headers['x-settings']), Buffer.concat(chunks))
          res.statusCode = ok ? 200 : 400
          res.end(body)
        })
      })
    },
  }
}

export default defineConfig({
  root: studio,
  resolve: { alias: { '@tauri-apps/api/core': fileURLToPath(new URL('tauri.ts', import.meta.url)) } },
  plugins: [react(), tailwind(), visionWorker()],
  server: { host: '127.0.0.1', port: 1421, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
})
