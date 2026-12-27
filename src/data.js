import Papa from 'papaparse'

export const COLUMNS = ['company', 'invoice_no', 'amount', 'grand_total', 'amount_due', 'due_date', 'review_required', 'review_reason']

const nf = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const fmt = (n) => (Number.isFinite(n) ? nf.format(n) : '–')
export const pad = (n) => String(n).padStart(2, '0')
export const fmtStamp = (ms) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// Currency is inferred only from explicit codes or unambiguous names. Ambiguous symbols remain unknown.
export function detectCurrency(v) {
  const s = String(v ?? '').toUpperCase()
  const codes = [['PKR', /\bPKR\b|PAKISTANI\s+RUPEES?/], ['USD', /\bUSD\b|US\s+DOLLARS?/], ['GBP', /\bGBP\b|\bPOUNDS?\b|\bSTERLING\b/], ['EUR', /\bEUR\b|\bEUROS?\b/], ['INR', /\bINR\b|INDIAN\s+RUPEES?/], ['AED', /\bAED\b|DIRHAMS?/], ['CAD', /\bCAD\b|CANADIAN\s+DOLLARS?/], ['AUD', /\bAUD\b|AUSTRALIAN\s+DOLLARS?/]]
  const found = codes.filter(([, re]) => re.test(s)).map(([code]) => code)
  return found.length === 1 ? found[0] : 'Unknown currency'
}

export function parseAmount(v) {
  let s = String(v ?? '').replace(/[^\d.,-]/g, '')
  if (!s || /^[-.,]+$/.test(s)) return NaN
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  } else if (s.includes(',')) {
    s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.')
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : NaN
}

export function parseCsv(text) {
  const out = Papa.parse(text.replace(/^\uFEFF/, ''), {
    header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim(),
  })
  const fields = out.meta.fields || []
  const missing = COLUMNS.filter((c) => !fields.includes(c))
  const rows = out.data.map((r, id) => {
    const g = (k) => String(r[k] ?? '').trim()
    return {
      id, raw: COLUMNS.map(g),
      company: g('company'), invoice_no: g('invoice_no'),
      amount: parseAmount(g('amount')), grand_total: parseAmount(g('grand_total')), amount_due: parseAmount(g('amount_due')),
      amountCurrency: detectCurrency(g('amount')), grandTotalCurrency: detectCurrency(g('grand_total')), amountDueCurrency: detectCurrency(g('amount_due')),
      due_date: g('due_date'), review: /^(true|1|yes|y|t)$/i.test(g('review_required')), reason: g('review_reason'),
    }
  })
  return { rows, missing }
}

const decode = (buf) => new TextDecoder('utf-8').decode(buf)

export async function fetchInvoices() {
  const res = await fetch('/api/invoices.csv', { cache: 'no-store' })
  if (!res.ok) throw new Error('missing')
  const parsed = parseCsv(decode(await res.arrayBuffer()))
  return {
    ...parsed,
    name: decodeURIComponent(res.headers.get('X-Source-Name') || 'live_gmail_invoices.csv'),
    mtime: Number(res.headers.get('X-Source-Mtime')) || Date.now(),
  }
}

export async function readFile(file) {
  return { ...parseCsv(decode(await file.arrayBuffer())), name: file.name, mtime: file.lastModified, uploaded: true }
}

const SAMPLE_CSV = [
  'company,invoice_no,amount,grand_total,amount_due,due_date,review_required,review_reason',
  'Northstar Cloud Ltd,INV-2026-1041,USD 4200.00,USD 4830.00,USD 4830.00,2026-12-28,false,',
  'Atlas Logistics PK,INV-2026-1042,PKR 185000.00,PKR 214600.00,PKR 214600.00,2026-12-22,false,',
  'Meridian Freight Co,INV-2026-1043,USD 1950.00,USD 2100.00,USD 2500.00,2026-12-19,true,Amount due exceeds extracted grand total by USD 400.00',
  'Kestrel Design Studio,INV-2026-1044,GBP 1400.00,GBP 1680.00,GBP 0.00,2026-12-15,false,',
  'Crescent Textile Mills,INV-2026-1045,PKR 540000.00,PKR 626400.00,,2026-12-30,true,Amount due missing from invoice summary',
  'Vanguard Security Systems,INV-2026-1046,AED 9200.00,AED 9660.00,AED 9660.00,2027-01-05,false,',
  'Northstar Cloud Ltd,INV-2026-1047,USD 3100.00,USD 3565.00,USD 3565.00,2027-01-08,false,',
  'Solstice Energy Corp,,EUR 6400.00,EUR 7680.00,EUR 7680.00,,true,Missing invoice number and due date in source PDF',
  'Atlas Logistics PK,INV-2026-1049,PKR 92000.00,PKR 106720.00,PKR 50000.00,2026-12-24,false,',
  'Helios Medical Supplies,INV-2026-1050,USD 7850.00,USD 8478.00,USD 8478.00,2026-12-27,false,',
  'Meridian Freight Co,INV-2026-1051,USD 2400.00,USD 2592.00,USD 2592.00,2027-01-11,false,',
  'Aether Analytics GmbH,INV-2026-1052,EUR 4100.00,,EUR 4920.00,2027-01-03,true,Grand total not detected; verify tax line before approval',
].join('\n')

export function loadSampleInvoices() {
  return {
    ...parseCsv(SAMPLE_CSV),
    name: 'sample_invoices_preview.csv',
    mtime: Date.now(),
    sample: true,
  }
}

export function downloadCsv(rows, filename) {
  const csv = Papa.unparse({ fields: COLUMNS, data: rows.map((r) => r.raw) })
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

export function search(rows, q) {
  const s = q.trim().toLowerCase()
  return s ? rows.filter((r) => r.company.toLowerCase().includes(s) || r.invoice_no.toLowerCase().includes(s)) : rows
}

export const MISSING_FIELDS = [
  ['company', 'Company'], ['invoice_no', 'Invoice number'], ['amount', 'Amount'],
  ['grand_total', 'Grand total'], ['amount_due', 'Amount due'], ['due_date', 'Due date'],
]
export const FIELD_MAP = Object.fromEntries(MISSING_FIELDS)
export function isMissing(v) {
  return v == null || ['','unknown','not specified','none','null','n/a','na','-'].includes(String(v).trim().toLowerCase())
}
export function missingFields(row) {
  const values = { company: row.company, invoice_no: row.invoice_no, amount: row.raw?.[2], grand_total: row.raw?.[3], amount_due: row.raw?.[4], due_date: row.due_date }
  return MISSING_FIELDS.filter(([key]) => isMissing(values[key])).map(([, label]) => label)
}
export function fmtMoney(value, currency = 'Unknown currency') {
  if (!Number.isFinite(value)) return '—'
  const formatted = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
  return `${currency === 'Unknown currency' ? '' : currency + ' '}${formatted}${currency === 'Unknown currency' ? ' (currency unknown)' : ''}`
}

export function parseDate(s) {
  s = s.trim()
  let m
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return Date.UTC(+m[1], +m[2] - 1, +m[3])
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) {
    const a = +m[1], b = +m[2]
    if (a > 12) return Date.UTC(+m[3], b - 1, a)
    if (b > 12) return Date.UTC(+m[3], a - 1, b)
    return null // day/month order is ambiguous: do not guess
  }
  if (/[A-Za-z]/.test(s)) {
    const t = Date.parse(s)
    if (!Number.isNaN(t)) { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) }
  }
  return null
}

/* ---------- Dashboard logic ---------- */
export const DAY = 864e5
export const todayUTC = (d = new Date()) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
// The year is shown only for far-off dates, where "1 Jan" alone would mislead.
export const dayLabel = (t) =>
  new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: Math.abs(t - Date.now()) > 300 * DAY ? 'numeric' : undefined, timeZone: 'UTC' })
export const money = (n) =>
  n.toLocaleString('en-US', { minimumFractionDigits: n && Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })
export const curCode = (c) => (c === 'Unknown currency' ? 'Unknown' : c)
export const initials = (n) => (n || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()

// The CSV has no "paid" column: a past due date counts as overdue unless amount due is zero.
export function annotate(rows, today) {
  return rows.map((r) => {
    const due = parseDate(r.due_date)
    const days = due === null ? null : Math.round((due - today) / DAY)
    const status = r.amount_due <= 0 ? 'Nothing to pay'
      : days !== null && days < 0 ? 'Overdue'
      : r.review ? 'Check' : 'Due'
    return { ...r, due, days, status }
  })
}

export const isUnpaid = (r) => r.status !== 'Nothing to pay'

// One entry per currency; unlike currencies are never added together.
export function owedByCurrency(rows) {
  const m = new Map()
  rows.forEach((r) => {
    const known = Number.isFinite(r.amount_due)
    const cur = known ? r.amountDueCurrency : Number.isFinite(r.grand_total) ? r.grandTotalCurrency : r.amountCurrency
    const e = m.get(cur) || { cur, sum: 0, count: 0, open: 0, missing: 0, overdue: 0, week: 0, later: 0, undated: 0 }
    e.count += 1
    if (!known) e.missing += 1
    else if (r.amount_due > 0) {
      e.sum += r.amount_due
      e.open += 1
      e[r.days === null ? 'undated' : r.days < 0 ? 'overdue' : r.days <= 7 ? 'week' : 'later'] += r.amount_due
    }
    m.set(cur, e)
  })
  return [...m.values()].sort((a, b) => b.count - a.count || b.sum - a.sum)
}

export const sumLabel = (rows) =>
  owedByCurrency(rows).filter((c) => c.open).map((c) => `${curCode(c.cur)} ${money(c.sum)}`).join(' + ') || 'Amount missing'

export const amountLabel = (r) =>
  Number.isFinite(r.amount_due) ? `${curCode(r.amountDueCurrency)} ${money(r.amount_due)}` : 'Amount missing'

export function shortFlag(r) {
  if (!Number.isFinite(r.amount_due)) return 'Amount missing'
  if (!Number.isFinite(r.grand_total)) return 'No grand total'
  if (!r.due_date) return 'No due date'
  if (!r.invoice_no) return 'No invoice no.'
  if (r.amount_due > r.grand_total && r.amountDueCurrency === r.grandTotalCurrency)
    return `${money(r.amount_due - r.grand_total)} over total`
  return 'Needs review'
}

export function vendorCounts(rows) {
  const m = new Map()
  rows.filter((r) => r.company).forEach((r) => {
    const k = r.company.toLowerCase()
    const e = m.get(k) || { name: r.company, total: 0, review: 0 }
    e.total += 1
    if (r.review) e.review += 1
    m.set(k, e)
  })
  return [...m.values()].sort((a, b) => b.total - a.total)
}

// Grand total (or amount) and amount due, per vendor per currency.
export function billedByVendor(rows) {
  const m = new Map()
  const add = (r, cur, field, v) => {
    const k = `${cur}::${r.company.toLowerCase()}`
    const e = m.get(k) || { name: r.company, cur, total: 0, due: 0 }
    e[field] += v
    m.set(k, e)
  }
  rows.filter((r) => r.company).forEach((r) => {
    const gt = Number.isFinite(r.grand_total)
    const v = gt ? r.grand_total : r.amount
    if (Number.isFinite(v)) add(r, gt ? r.grandTotalCurrency : r.amountCurrency, 'total', v)
    if (Number.isFinite(r.amount_due)) add(r, r.amountDueCurrency, 'due', r.amount_due)
  })
  return [...m.values()].sort((a, b) => a.cur.localeCompare(b.cur) || b.total - a.total)
}

export function fieldBreakdown(rows) {
  return MISSING_FIELDS.map(([key, label]) => {
    const missing = rows.filter((r) => missingFields(r).includes(label)).length
    return { key, label, missing, present: rows.length - missing }
  })
}
