import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BarChart3,
  Check,
  LayoutGrid,
  AlignLeft,
  Database,
  Moon,
  Plus,
  Play,
  RefreshCw,
  Search,
  Sun,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import {
  annotate, fetchInvoices, fmtStamp, initials, loadSampleInvoices, readFile, search, todayUTC, vendorCounts,
} from './data'
import { isMuted, play, setMuted } from './sound'
import { Analytics, InvoiceDrawer, Invoices, Overview, Review, SettingsView } from './views'

const PAGES = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'invoices', label: 'All invoices', icon: AlignLeft },
  { id: 'review', label: 'Review queue', icon: Check },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, sub: 'Each currency is shown on its own and never added together' },
  { id: 'settings', label: 'Data', title: 'Data and schema', icon: Database },
]
const EASE = [0.22, 1, 0.36, 1]
const fromHash = () => (PAGES.find((p) => p.id === location.hash.slice(1)) ? location.hash.slice(1) : 'overview')
const getInitialTheme = () => {
  try {
    return localStorage.getItem('invoiceflow-theme-v2') || 'light'
  } catch {
    return 'light'
  }
}

export default function App() {
  const [page, setPage] = useState(fromHash)
  const [theme, setTheme] = useState(getInitialTheme)
  const [query, setQuery] = useState('')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshedAt, setRefreshedAt] = useState(null)
  const [selectedInvoice, setSelectedInvoice] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [today, setToday] = useState(todayUTC)
  const [muted, setMutedState] = useState(isMuted)

  const fileRef = useRef(null)
  const searchRef = useRef(null)
  const dragDepth = useRef(0)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try {
      localStorage.setItem('invoiceflow-theme-v2', theme)
    } catch {
      /* ignore */
    }
  }, [theme])

  useEffect(() => {
    const h = () => setPage(fromHash())
    addEventListener('hashchange', h)
    return () => removeEventListener('hashchange', h)
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Roll the dates over if the dashboard stays open past midnight.
  useEffect(() => {
    const t = setInterval(() => setToday(todayUTC()), 60_000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    // composedPath, because a button that swaps its icon detaches e.target before we get here.
    const tap = (e) => e.composedPath().some((n) => n.matches?.('button, a[href]')) && play('tap')
    document.addEventListener('click', tap)
    return () => document.removeEventListener('click', tap)
  }, [])

  const openInvoice = useCallback((invoice) => {
    play('open')
    setSelectedInvoice(invoice)
  }, [])
  const closeInvoice = useCallback(() => {
    play('close')
    setSelectedInvoice(null)
  }, [])
  const toggleSound = () => {
    setMuted(!muted)
    setMutedState(!muted)
  }

  const go = (id) => {
    location.hash = id
  }

  const load = useCallback(async (manual) => {
    setLoading(true)
    try {
      setData(await fetchInvoices())
      if (manual) {
        setRefreshedAt(Date.now())
        play('ok')
      }
    } catch {
      // Keep the rows already on screen.
      if (manual) play('error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const loadCsvFile = async (f) => {
    if (!f) return
    try {
      const next = await readFile(f)
      setData(next)
      setLoading(false)
      setRefreshedAt(Date.now())
      play(next.rows.length && !next.missing.length ? 'ok' : 'error')
    } catch {
      play('error')
    }
  }

  const onFile = async (e) => {
    const f = e.target.files?.[0]
    await loadCsvFile(f)
    e.target.value = ''
  }

  const pickFile = () => fileRef.current?.click()
  const handleSample = () => {
    setData(loadSampleInvoices())
    setLoading(false)
    setRefreshedAt(Date.now())
    play('ok')
  }

  const onDragEnter = (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
    dragDepth.current += 1
    setDragging(true)
  }
  const onDragOver = (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
  }
  const onDragLeave = (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }
  const onDrop = async (e) => {
    e.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    const f = e.dataTransfer?.files?.[0]
    if (f && (f.name.toLowerCase().endsWith('.csv') || f.type === 'text/csv')) {
      await loadCsvFile(f)
    } else {
      play('error')
    }
  }

  const all = useMemo(() => (data ? annotate(data.rows, today) : []), [data, today])
  const rows = useMemo(() => search(all, query), [all, query])
  const reviewCount = all.filter((r) => r.review).length
  const vendors = useMemo(() => vendorCounts(all), [all])
  const current = PAGES.find((p) => p.id === page) || PAGES[0]

  let body
  if (page === 'settings') {
    body = <SettingsView data={data} rows={all} pickFile={pickFile} loadSample={handleSample} onInspect={openInvoice} />
  } else if (loading && !data) {
    body = (
      <div className="empty">
        <RefreshCw className="spin" />
        <b>Connecting to local CSV bridge</b>
        <span>Reading /api/invoices.csv</span>
      </div>
    )
  } else if (!data) {
    body = (
      <section className="onboard">
        <div className="orb" />
        <h2>Inspect extracted invoices and isolate discrepancies</h2>
        <p>
          Place <code>live_gmail_invoices.csv</code> inside this project or its parent folder, drop any CSV file onto the
          window, or open the sample ledger.
        </p>
        <div className="bar2">
          <button className="btn on" onClick={pickFile}>
            <Upload /> Choose CSV file
          </button>
          <button className="btn" onClick={handleSample}>
            <Play /> Load sample ledger
          </button>
        </div>
      </section>
    )
  } else if (!data.rows.length) {
    body = (
      <div className="empty">
        <b>No invoices yet</b>
        <span>{data.name} has zero rows. Run the extraction engine, then click Refresh.</span>
      </div>
    )
  } else if (!rows.length) {
    body = (
      <div className="empty">
        <b>No matching records</b>
        <span>Nothing matched “{query}”. Try a vendor name or invoice number.</span>
        <button className="btn" onClick={() => setQuery('')}>
          Clear search
        </button>
      </div>
    )
  } else {
    body = {
      overview: <Overview rows={rows} today={today} onInspect={openInvoice} />,
      invoices: <Invoices rows={rows} onInspect={openInvoice} />,
      review: <Review rows={rows} onInspect={openInvoice} />,
      analytics: <Analytics rows={rows} today={today} />,
    }[page]
  }

  const count = `${all.length} invoice${all.length === 1 ? '' : 's'} from ${vendors.length} vendor${vendors.length === 1 ? '' : 's'}`
  const headline = () => {
    if (page !== 'overview') return current.title || current.label
    const late = rows.filter((r) => r.status === 'Overdue').length
    const soon = rows.filter((r) => r.status !== 'Nothing to pay' && r.days !== null && r.days >= 0 && r.days <= 7).length
    return `${late} payment${late === 1 ? '' : 's'} overdue, ${soon} due in the next 7 days`
  }
  const sub = () => {
    if (!data) return current.sub
    if (page === 'overview') return `${new Date(today).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} · ${count}`
    if (page === 'invoices') return count
    if (page === 'review') return `${reviewCount} invoice${reviewCount === 1 ? ' needs' : 's need'} a person to look before payment`
    if (page === 'settings') return `${all.length} rows`
    return current.sub
  }

  return (
    <div
      className="page"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="app">
        <header>
          <span className="logo">InvoiceFlow</span>
          <nav aria-label="Main navigation">
            {PAGES.map((p) => (
              <a key={p.id} className={'btn' + (page === p.id ? ' on' : '')} href={'#' + p.id} aria-current={page === p.id ? 'page' : undefined}>
                {p.label}
                {p.id === 'review' && reviewCount > 0 && <span className="chip">{reviewCount}</span>}
              </a>
            ))}
          </nav>

          <div className="tools">
            <label className="btn search">
              <Search />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search invoices"
                aria-label="Search invoices"
              />
              {query ? (
                <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">
                  <X />
                </button>
              ) : (
                <kbd className="keycap" aria-hidden>/</kbd>
              )}
            </label>
            {vendors.length > 0 && (
              <span className="stack" aria-hidden>
                {vendors.slice(0, 3).map((v) => <span className="av" key={v.name} title={v.name}>{initials(v.name)}</span>)}
                {vendors.length > 3 && <span className="av">+{vendors.length - 3}</span>}
              </span>
            )}
            <button className="btn icon" onClick={() => load(true)} disabled={loading} aria-label="Refresh" title="Refresh">
              <RefreshCw className={loading ? 'spin' : ''} />
            </button>
            <button
              className="btn icon"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
              title={theme === 'light' ? 'Dark theme' : 'Light theme'}
            >
              {theme === 'light' ? <Moon /> : <Sun />}
            </button>
            <button
              className="btn icon"
              onClick={toggleSound}
              aria-label="Sound effects"
              aria-pressed={!muted}
              title={muted ? 'Sound off' : 'Sound on'}
            >
              {muted ? <VolumeX /> : <Volume2 />}
            </button>
            <button className="btn on" onClick={pickFile}>
              <Plus /> Open CSV
            </button>
          </div>
        </header>

        <aside className="rail">
          {PAGES.map((p) => (
            <a key={p.id} className={page === p.id ? 'on' : ''} href={'#' + p.id} aria-label={p.label} title={p.label}>
              <p.icon />
            </a>
          ))}
        </aside>

        <main>
          <h1>{data ? headline() : current.title || current.label}</h1>
          <p className="sub">
            {sub()}
            {data && (
              <>
                {' · '}
                <i className={'dot' + (data.sample ? ' sample' : '')} /> {data.name}
                {data.sample && ' (sample data)'}
                {' · '}updated {fmtStamp(data.mtime)}
                {refreshedAt && ` · synced ${new Date(refreshedAt).toLocaleTimeString('en-GB')}`}
                {query && ` · ${rows.length} of ${all.length} matched “${query}”`}
              </>
            )}
          </p>

        <AnimatePresence mode="wait">
          <motion.div
            key={page + (data ? (data.sample ? 's' : 'd') : 'n')}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: EASE }}
          >
            {body}
          </motion.div>
        </AnimatePresence>

        <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={onFile} />
        </main>
      </div>

      <InvoiceDrawer invoice={selectedInvoice} onClose={closeInvoice} />

      <AnimatePresence>
        {dragging && (
          <motion.div
            className="drop-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <div className="drop-box">
              <Upload />
              <b>Drop CSV file to inspect</b>
              <span>Parsed locally in your browser</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
