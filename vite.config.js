import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Read-only bridge: serves ONLY live_gmail_invoices.csv at /api/invoices.csv.
// It never touches the Python engine, Gmail, AI keys or any other file.
const here = path.dirname(fileURLToPath(import.meta.url))
const CSV = 'live_gmail_invoices.csv'
const candidates = () =>
  [process.env.INVOICE_CSV, path.join(here, CSV), path.join(here, '..', CSV)].filter(Boolean)

function invoiceCsv() {
  const handler = (req, res, next) => {
    if (req.url.split('?')[0] !== '/api/invoices.csv') return next()
    const file = candidates().find((p) => fs.existsSync(p))
    if (!file) { res.statusCode = 404; res.end('CSV not found'); return }
    const stat = fs.statSync(file)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Source-Name', encodeURIComponent(path.basename(file)))
    res.setHeader('X-Source-Mtime', String(stat.mtimeMs))
    fs.createReadStream(file).pipe(res)
  }
  return {
    name: 'invoice-csv',
    configureServer(s) { s.middlewares.use(handler) },
    configurePreviewServer(s) { s.middlewares.use(handler) },
  }
}

export default defineConfig({ plugins: [react(), invoiceCsv()] })
