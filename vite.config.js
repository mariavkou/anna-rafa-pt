import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

// Serve clean customer URLs in development/preview and emit directory entry
// points so direct visits also work on static hosts without rewrite rules.
function customerRoutes() {
  let outputDirectory
  let building = false
  const rewrite = server => {
    server.middlewares.use((req, _res, next) => {
      if (/^\/(profile|booking|my-bookings)\/?(?:\?|$)/.test(req.url || '')) {
        req.url = req.url.replace(/^\/(profile|booking|my-bookings)\/?/, '/bookings.html')
      }
      next()
    })
  }
  return {
    name: 'customer-routes',
    configResolved(config) { building = config.command === 'build'; outputDirectory = resolve(config.root, config.build.outDir) },
    configureServer: rewrite,
    configurePreviewServer: rewrite,
    async closeBundle() {
      if (!building) return
      const html = await readFile(resolve(outputDirectory, 'bookings.html'), 'utf8')
      for (const route of ['profile', 'booking', 'my-bookings']) {
        await mkdir(resolve(outputDirectory, route), { recursive: true })
        await writeFile(resolve(outputDirectory, route, 'index.html'), html)
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), customerRoutes()],
  build: {
    rollupOptions: {
      input: { main: 'index.html', bookings: 'bookings.html', admin: 'admin.html' },
    },
  },
  base: '/',
})
