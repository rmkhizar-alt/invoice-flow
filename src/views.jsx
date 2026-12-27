import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Download, Upload, X } from 'lucide-react'
import {
  COLUMNS, DAY, FIELD_MAP, MISSING_FIELDS, amountLabel, billedByVendor, curCode, dayLabel, downloadCsv, fieldBreakdown,
  fmtMoney, fmtStamp, initials, isUnpaid, missingFields, money, owedByCurrency, shortFlag, sumLabel, vendorCounts,
} from './data'

const EASE = [0.22, 1, 0.36, 1]
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
const cls = (status) => (status === 'Nothing to pay' ? '' : status)

export const Pill = ({ review }) => (
  <span className={'chip ' + (review ? 'Check' : 'Due')}>{review ? 'Needs review' : 'Cleared'}</span>
)
const Chip = ({ status, children }) => <span className={'chip ' + cls(status)}>{children || status}</span>
const Av = ({ name }) => <span className="av" aria-hidden>{initials(name)}</span>
const vendor = (r) => r.company || 'Unknown vendor'

const Bar = ({ label, value, max, text, onClick, active }) => {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className={'hb' + (active ? ' sel' : '')} onClick={onClick}>
      <span title={label}>{label}</span>
      <span><i style={{ width: `${max > 0 ? Math.max(0, value / max) * 100 : 0}%` }} /></span>
      <b>{text ?? value}</b>
    </Tag>
  )
}

/* ---------- Overview ---------- */
const COL = 100 / 31
const TODAY_COL = 6
const at = (cols) => `${cols * COL}%`

function Timeline({ rows, today, onInspect }) {
  const [showAll, setShowAll] = useState(false)
  const start = today - TODAY_COL * DAY
  const days = Array.from({ length: 31 }, (_, i) => {
    const d = new Date(start + i * DAY)
    return { i, date: d.getUTCDate(), letter: 'SMTWTFS'[d.getUTCDay()], weekend: d.getUTCDay() % 6 === 0 }
  })
  const dated = rows.filter((r) => isUnpaid(r) && r.due !== null).sort((a, b) => a.due - b.due)
  const undated = rows.filter((r) => isUnpaid(r) && r.due === null)
  const zero = rows.filter((r) => !isUnpaid(r))
  const names = (list, text) =>
    list.slice(0, 3).map((r) => `${vendor(r)} ${text(r)}`).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '')

  return (
    <section className="card">
      <div className="top">
        <h2>Payment timeline</h2>
        <small>Bars show time between today and the due date</small>
        <span className="chip Overdue">Overdue</span>
        <span className="chip Due">Due</span>
        <span className="chip Check">Check first</span>
      </div>
      <div className="scroll">
        <div className="tl">
          <div className="line head">
            <small>Vendor</small>
            <div className="days">
              {days.map((d) => (
                <span key={d.i} className={d.i === TODAY_COL ? 't' : ''}>
                  <small>{d.letter}</small>
                  {d.date}
                </span>
              ))}
            </div>
          </div>
          {(showAll ? dated : dated.slice(0, 10)).map((r) => {
            const i = TODAY_COL + r.days
            const past = r.days < 0
            const left = past ? Math.max(i, 0) : TODAY_COL + 0.5
            const width = past ? TODAY_COL + 0.5 - left : Math.min(i + 1, 31) - left
            const inside = !past && i >= 13
            const tag = <b>{amountLabel(r)}</b>
            return (
              <button className="line" key={r.id} onClick={() => onInspect(r)}>
                <span className="who">
                  <Av name={r.company} />
                  <span>
                    {vendor(r)}
                    <small>Due {dayLabel(r.due)}{i > 30 ? ' →' : ''}</small>
                  </span>
                </span>
                <span className="track">
                  {days.filter((d) => d.weekend).map((d) => <i className="we" key={d.i} style={{ left: at(d.i) }} />)}
                  <i className="now" style={{ left: at(TODAY_COL + 0.5) }} />
                  <span className={'bar ' + r.status} style={{ left: at(left), width: at(width) }}>
                    {inside && (
                      <>
                        {tag}
                        <span className="chip">{r.status === 'Check' ? 'Check first' : r.status}</span>
                      </>
                    )}
                  </span>
                  {!inside && <span className="out" style={{ left: `calc(${at(left + width)} + 8px)` }}>{tag}</span>}
                </span>
              </button>
            )
          })}
        </div>
      </div>
      {dated.length > 10 && (
        <button className="btn gap" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `Show all ${dated.length} invoices`}
        </button>
      )}
      {undated.length + zero.length > 0 && (
        <small className="gap">
          Not on the timeline:{' '}
          {[
            undated.length && names(undated, (r) => `${amountLabel(r)} (${r.due_date ? `unreadable date “${r.due_date}”` : 'no due date'})`),
            zero.length && names(zero, (r) => `${amountLabel(r)} (nothing to pay)`),
          ].filter(Boolean).join(', ')}.
        </small>
      )}
    </section>
  )
}

function FollowUps({ rows, onInspect }) {
  // Group by vendor: overdue first, then whatever falls due in the next 7 days.
  const groups = new Map()
  rows
    .filter((r) => isUnpaid(r) && r.days !== null && r.days <= 7)
    .sort((a, b) => a.due - b.due)
    .forEach((r) => {
      const key = `${r.status === 'Overdue'}::${r.company.toLowerCase()}`
      groups.set(key, [...(groups.get(key) || []), r])
    })
  const list = [...groups.values()]

  return (
    <section className="card">
      <h2>Follow-ups</h2>
      {!list.length && <p className="item">Nothing is overdue or due in the next 7 days.</p>}
      {list.slice(0, 3).map((g) => {
        const [r] = g
        const late = r.status === 'Overdue'
        const range = [...new Set([g[0].due, g[g.length - 1].due].map(dayLabel))].join(' – ')
        return (
          <button className={'item' + (late ? ' hi' : '')} key={r.id} onClick={() => onInspect(r)}>
            <span>
              <b>{late ? 'Pay ' : ''}{vendor(r)}{g.length > 1 ? `, ${g.length} invoices` : ''}</b>
              <small>{sumLabel(g)}{r.reason ? ` · ${r.reason}` : ''}</small>
            </span>
            <span className={'chip' + (late ? ' Overdue' : '')}>{late ? `${plural(-r.days, 'day')} late` : range}</span>
          </button>
        )
      })}
      {list.length > 3 && <a className="more-link" href="#invoices">+{list.length - 3} more in All invoices</a>}
    </section>
  )
}

function Ask({ rows }) {
  const [answer, setAnswer] = useState(null)
  const [q, setQ] = useState('')
  const open = rows.filter(isUnpaid)
  const main = owedByCurrency(rows)[0]
  const match = q ? open.filter((r) => r.company.toLowerCase().includes(q.toLowerCase())) : []
  const describe = (r) => `${vendor(r)}, ${amountLabel(r)}, ${r.due === null ? 'no due date' : `due ${dayLabel(r.due)}`}`
  const list = (l, none) => (l.length ? l.slice(0, 5).map(describe).join('; ') + (l.length > 5 ? ` and ${l.length - 5} more.` : '.') : none)
  const questions = {
    overdue: ['Overdue', () => list(open.filter((r) => r.status === 'Overdue'), 'Nothing is overdue.')],
    week: ['Next 7 days', () => {
      const l = open.filter((r) => r.days !== null && r.days >= 0 && r.days <= 7)
      return l.length ? `${plural(l.length, 'invoice')}: ${sumLabel(l)}.` : 'Nothing is due in the next 7 days.'
    }],
    total: [`${curCode(main.cur)} total`, () => `${curCode(main.cur)} ${money(main.sum)} still to pay across ${plural(main.open, 'invoice')}.`],
  }
  const text = q
    ? match.length ? list(match) : 'No unpaid invoice for a vendor with that name.'
    : answer ? questions[answer][1]() : 'Pick a question above.'

  return (
    <section className="card ai">
      <div className="orb" />
      <h2>What do you want to check?</h2>
      {Object.entries(questions).map(([k, [label]]) => (
        <button className="btn" key={k} onClick={() => { setQ(''); setAnswer(k) }}>{label}</button>
      ))}
      <p className="ans" aria-live="polite">{text}</p>
      <input className="btn field" placeholder="Ask about a vendor" aria-label="Ask about a vendor" value={q} onChange={(e) => setQ(e.target.value)} />
    </section>
  )
}

export function Overview({ rows, today, onInspect }) {
  const currencies = owedByCurrency(rows)
  const cards = currencies.slice(0, 3)
  const extra = currencies.slice(3).map((c) => `${curCode(c.cur)} ${money(c.sum)}`).join(' · ')
  const review = rows.filter((r) => r.review)

  return (
    <>
      <div className="kpis" style={{ '--n': cards.length }}>
        {cards.map((c, i) => (
          <div className="card" key={c.cur}>
            <small>{curCode(c.cur)} still to pay</small>
            <div className="num">{money(c.sum)}</div>
            {i === 0 && (
              <>
                <div className="meter">
                  <i className="Overdue" style={{ flex: c.overdue }} />
                  <i className="Due" style={{ flex: c.week }} />
                  <i style={{ flex: c.later + c.undated }} />
                </div>
                <small>
                  {money(c.overdue)} overdue · {money(c.week)} next 7 days · {money(c.later)} later
                  {c.undated > 0 && ` · ${money(c.undated)} no date`}
                </small>
              </>
            )}
            {c.missing > 0 && <small>{plural(c.missing, 'invoice')} {c.missing === 1 ? 'has' : 'have'} no amount yet</small>}
            {i === 2 && extra && <small>{extra}</small>}
          </div>
        ))}
        <div className="card">
          <small>Check before paying</small>
          <div className="num">{review.length} of {rows.length}</div>
          <div className="meter">
            <i className="Check" style={{ flex: review.length }} />
            <i style={{ flex: rows.length - review.length }} />
          </div>
          <small>{review.length ? 'Open the review queue below' : 'Queue is clear'}</small>
        </div>
      </div>

      <Timeline rows={rows} today={today} onInspect={onInspect} />

      <div className="low">
        <FollowUps rows={rows} onInspect={onInspect} />
        <section className="card">
          <h2><a href="#review">Review queue →</a></h2>
          {!review.length && <p className="item">Nothing needs review.</p>}
          <div className="two">
            {review.slice(0, 4).map((r) => (
              <button className="item" key={r.id} onClick={() => onInspect(r)}>
                <Av name={r.company} />
                <b>{vendor(r)}</b>
                <span className="chip Check">{shortFlag(r)}</span>
              </button>
            ))}
          </div>
          {review.length > 4 && <a className="more-link" href="#review">+{review.length - 4} more</a>}
        </section>
        <Ask rows={rows} />
      </div>
    </>
  )
}

/* ---------- Analytics ---------- */
function DueWeeks({ rows, today }) {
  const currencies = owedByCurrency(rows).filter((c) => c.open)
  const [picked, setPicked] = useState(null)
  const cur = currencies.find((c) => c.cur === picked)?.cur ?? currencies[0]?.cur
  const cols = [
    { label: 'Overdue', from: -Infinity, to: -1, tone: 'Overdue' },
    ...[0, 1, 2, 3].map((w) => ({
      label: `${dayLabel(today + w * 7 * DAY)} – ${dayLabel(today + (w * 7 + 6) * DAY)}`, from: w * 7, to: w * 7 + 6,
    })),
    { label: 'Later', from: 28, to: Infinity },
  ].map((c) => ({
    ...c,
    sum: rows
      .filter((r) => r.amountDueCurrency === cur && r.amount_due > 0 && r.days !== null && r.days >= c.from && r.days <= c.to)
      .reduce((n, r) => n + r.amount_due, 0),
  }))
  const shown = cols.filter((c) => c.label !== 'Later' || c.sum)
  const max = Math.max(...shown.map((c) => c.sum), 1)

  return (
    <div className="card">
      <div className="top">
        <h2>{cur ? curCode(cur) : ''} by due week</h2>
        {currencies.length > 1 && currencies.map((c) => (
          <button key={c.cur} className={'btn sm' + (c.cur === cur ? ' on' : '')} onClick={() => setPicked(c.cur)}>{curCode(c.cur)}</button>
        ))}
      </div>
      <div className="cols">
        {shown.map((c) => (
          <div key={c.label}>
            <b>{money(c.sum)}</b>
            <i className={c.tone || ''} style={{ height: (c.sum / max) * 142 }} />
            <small>{c.label}</small>
          </div>
        ))}
      </div>
    </div>
  )
}

export function Analytics({ rows, today }) {
  const vendors = vendorCounts(rows).slice(0, 10)
  const billed = billedByVendor(rows)
  const peak = {}
  billed.forEach((b) => { peak[b.cur] = Math.max(peak[b.cur] || 0, b.total) })
  const statuses = ['Overdue', 'Due', 'Check', 'Nothing to pay']

  return (
    <div className="half">
      <DueWeeks rows={rows} today={today} />
      <div className="card">
        <h2>Still to pay by currency</h2>
        {owedByCurrency(rows).map((c) => (
          <div className="hb" key={c.cur}>
            <span>{curCode(c.cur)}</span>
            <small>{c.missing ? `${plural(c.missing, 'amount')} missing` : ''}</small>
            <b>{money(c.sum)}</b>
          </div>
        ))}
      </div>
      <div className="card">
        <h2>Invoices by status</h2>
        {statuses.map((s) => <Bar key={s} label={s} value={rows.filter((r) => r.status === s).length} max={rows.length} />)}
      </div>
      <div className="card">
        <h2>Invoices by vendor</h2>
        {vendors.map((v) => (
          <Bar key={v.name} label={v.name} value={v.total} max={vendors[0].total} text={v.review ? `${v.total} · ${v.review} check` : v.total} />
        ))}
      </div>
      <div className="card wide">
        <h2>Billed by vendor and currency</h2>
        <div className="scroll">
          <table>
            <thead><tr><th>Vendor</th><th>Currency</th><th className="bar-col">Grand total / amount</th><th className="r">Total</th><th className="r">Amount due</th></tr></thead>
            <tbody>
              {billed.map((b) => (
                <tr key={b.cur + b.name}>
                  <td>{b.name}</td>
                  <td>{curCode(b.cur)}</td>
                  <td><i className="meterline" style={{ width: `${peak[b.cur] > 0 ? Math.max(0, b.total / peak[b.cur]) * 100 : 0}%` }} /></td>
                  <td className="r">{money(b.total)}</td>
                  <td className="r"><b>{money(b.due)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

/* ---------- All invoices ---------- */
const COLS = [
  { k: 'company', label: 'Vendor' },
  { k: 'invoice_no', label: 'Invoice #' },
  { k: 'due', label: 'Due date', num: true },
  { k: 'status', label: 'Status' },
  { k: 'reason', label: 'Note' },
  { k: 'amount', label: 'Amount', num: true, right: true },
  { k: 'grand_total', label: 'Grand total', num: true, right: true },
  { k: 'amount_due', label: 'Amount due', num: true, right: true },
]

const cmp = (a, b, num) => {
  if (num) {
    const x = Number.isFinite(a)
    const y = Number.isFinite(b)
    return x && y ? a - b : x ? -1 : y ? 1 : 0
  }
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
}

const FILTERS = {
  All: () => true,
  Overdue: (r) => r.status === 'Overdue',
  Due: (r) => r.status === 'Due',
  Check: (r) => r.status === 'Check',
  'Nothing to pay': (r) => r.status === 'Nothing to pay',
  Cleared: (r) => !r.review,
  'Needs review': (r) => r.review,
  'Missing fields': (r) => missingFields(r).length > 0,
}

export function Invoices({ rows, onInspect }) {
  const [filter, setFilter] = useState('All')
  const [sort, setSort] = useState({ k: null, dir: 1 })
  const [limit, setLimit] = useState(50)

  const view = useMemo(() => {
    const r = rows.filter(FILTERS[filter])
    if (!sort.k) return r
    const col = COLS.find((c) => c.k === sort.k)
    return r.sort((a, b) => sort.dir * cmp(a[sort.k], b[sort.k], col.num))
  }, [rows, filter, sort])

  const toggle = (k) =>
    setSort((s) => (s.k === k ? (s.dir === 1 ? { k, dir: -1 } : { k: null, dir: 1 }) : { k, dir: 1 }))

  return (
    <section className="card">
      <div className="bar2">
        {Object.entries(FILTERS).map(([name, test]) => (
          <button key={name} className={'btn' + (filter === name ? ' on' : '')} aria-pressed={filter === name} onClick={() => { setFilter(name); setLimit(50) }}>
            {name} <span className="chip">{rows.filter(test).length}</span>
          </button>
        ))}
        <button className="btn push" onClick={() => downloadCsv(view, 'invoices_export.csv')}>
          <Download /> Export CSV
        </button>
      </div>

      {!view.length ? (
        <p className="item">No invoices match this filter.</p>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {COLS.map((c) => (
                  <th key={c.k} className={c.right ? 'r' : ''} aria-sort={sort.k === c.k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                    <button onClick={() => toggle(c.k)}>
                      {c.label}
                      {sort.k === c.k && (sort.dir === 1 ? <ArrowUp /> : <ArrowDown />)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.slice(0, limit).map((r) => (
                <tr key={r.id} className="clickable" tabIndex={0} onClick={() => onInspect(r)} onKeyDown={(e) => e.key === 'Enter' && onInspect(r)}>
                  <td><span className="who"><Av name={r.company} /><b>{r.company || '–'}</b></span></td>
                  <td>{r.invoice_no || '–'}</td>
                  <td>{r.due === null ? r.due_date || 'No date' : dayLabel(r.due)}</td>
                  <td><Chip status={r.status} /></td>
                  <td className="reason">{r.reason || '—'}</td>
                  <td className="r">{fmtMoney(r.amount, r.amountCurrency)}</td>
                  <td className="r">{fmtMoney(r.grand_total, r.grandTotalCurrency)}</td>
                  <td className="r"><b>{fmtMoney(r.amount_due, r.amountDueCurrency)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {view.length > limit && (
        <button className="btn gap" onClick={() => setLimit((l) => l + 100)}>Show more ({view.length - limit} remaining)</button>
      )}
    </section>
  )
}

/* ---------- Review queue ---------- */
export function Review({ rows, onInspect }) {
  const rev = useMemo(() => rows.filter((r) => r.review), [rows])
  const [activeId, setActiveId] = useState(() => rev[0]?.id ?? null)
  const active = rev.find((r) => r.id === activeId) || rev[0] || null

  useEffect(() => {
    if (!rev.length) return
    const onKey = (e) => {
      if (document.activeElement?.tagName === 'INPUT') return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const idx = rev.findIndex((r) => r.id === active?.id)
        if (idx === -1) return
        e.preventDefault()
        const nextIdx = e.key === 'ArrowDown' ? Math.min(rev.length - 1, idx + 1) : Math.max(0, idx - 1)
        setActiveId(rev[nextIdx].id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rev, active])

  if (!active) {
    return (
      <div className="empty">
        <b>Review queue is clear</b>
        <span>Flagged invoices will appear here after the next extraction run.</span>
      </div>
    )
  }

  const figure = (value, cur, raw) => (Number.isFinite(value) ? fmtMoney(value, cur) : raw || 'Missing')
  const figures = [
    ['Invoice number', active.invoice_no || 'Missing'],
    ['Due date', active.due === null ? active.due_date || 'Missing' : new Date(active.due).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })],
    ['Amount', figure(active.amount, active.amountCurrency, active.raw[2])],
    ['Grand total', figure(active.grand_total, active.grandTotalCurrency, active.raw[3])],
    ['Amount due', figure(active.amount_due, active.amountDueCurrency, active.raw[4])],
  ]

  return (
    <>
      <div className="bar2">
        <small className="grow">Use ↑ ↓ to step through the queue</small>
        <button className="btn" onClick={() => downloadCsv(rev, 'review_queue.csv')}><Download /> Export queue CSV</button>
      </div>
      <div className="split">
        <div className="card list">
          {rev.map((r) => (
            <button key={r.id} className={'item q' + (r.id === active.id ? ' sel' : '')} onClick={() => setActiveId(r.id)}>
              <b>{vendor(r)}</b>
              <span>{amountLabel(r)}</span>
            </button>
          ))}
        </div>
        <div className="card">
          <div className="top">
            <h2>{vendor(active)}</h2>
            <button className="btn sm push" onClick={() => onInspect(active)}>Full record</button>
          </div>
          <div className="item hi">
            <span>
              <b>{active.reason || 'Flagged for manual verification'}</b>
              <small>Check the source PDF before you schedule payment.</small>
            </span>
          </div>
          <div className="f3 gap">
            {figures.map(([label, v]) => (
              <div className={'item' + (v === 'Missing' ? ' hi' : '')} key={label}>
                <small>{label}</small>
                <b>{v}</b>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}

/* ---------- Data and schema ---------- */
export function SettingsView({ data, rows, pickFile, loadSample, onInspect }) {
  const [field, setField] = useState(null)
  const total = rows.length * MISSING_FIELDS.length
  const present = total - rows.reduce((n, r) => n + missingFields(r).length, 0)
  const pct = total ? Math.round((present / total) * 100) : 0
  const affected = field ? rows.filter((r) => missingFields(r).includes(FIELD_MAP[field])) : []
  const info = [
    ['File', data?.name ?? 'Not loaded'],
    ['Source', !data ? '–' : data.sample ? 'Built-in sample preview' : data.uploaded ? 'Chosen in browser' : 'Local file via dev server'],
    ['Last modified', data ? fmtStamp(data.mtime) : '–'],
    ['Invoices loaded', data ? data.rows.length.toLocaleString() : '–'],
  ]

  return (
    <>
      {data && (
        <div className="split">
          <div className="card center">
            <h2>Completeness</h2>
            <div className="ring" style={{ '--p': `${pct}%` }}><b>{pct}%</b></div>
            <p>{present} of {total} values present</p>
          </div>
          <div className="card">
            <h2>Fields</h2>
            {fieldBreakdown(rows).map((f) => (
              <Bar
                key={f.key}
                label={f.label}
                value={f.present}
                max={rows.length}
                text={`${f.present} / ${rows.length}`}
                active={field === f.key}
                onClick={f.missing ? () => setField(field === f.key ? null : f.key) : undefined}
              />
            ))}
            {affected.length > 0 && (
              <div className="gap">
                <small>Missing {FIELD_MAP[field].toLowerCase()}</small>
                {affected.map((r) => (
                  <button className="item q" key={r.id} onClick={() => onInspect(r)}>
                    <b>{vendor(r)}</b>
                    <span>{r.invoice_no || 'No invoice number'}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="half gap">
        <div className="card">
          <h2>Data source</h2>
          <small>Read-only. Source CSV files are never modified.</small>
          <div className="kv-list">
            {info.map(([k, v]) => <div className="kv" key={k}><span>{k}</span><span>{v}</span></div>)}
          </div>
          <div className="bar2 gap">
            <button className="btn on" onClick={pickFile}><Upload /> Choose CSV file</button>
            <button className="btn" onClick={loadSample}>Load sample preview</button>
          </div>
          <small>Drag and drop any <code>.csv</code> file onto the window, or set <code>INVOICE_CSV</code> before starting Vite.</small>
        </div>
        <div className="card">
          <h2>Expected CSV schema</h2>
          <div className="kv-list">
            {COLUMNS.map((c) => {
              const miss = data?.missing.includes(c)
              return (
                <div className="kv" key={c}>
                  <span><code>{c}</code></span>
                  <span>{!data ? '–' : <span className={'chip ' + (miss ? 'Check' : 'Due')}>{miss ? 'Missing' : 'Present'}</span>}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </>
  )
}

/* ---------- Slide-Over Invoice Drawer ---------- */
export function InvoiceDrawer({ invoice, onClose }) {
  useEffect(() => {
    if (!invoice) return
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [invoice, onClose])

  const gaps = invoice ? missingFields(invoice) : []

  return (
    <AnimatePresence>
      {invoice && (
        <motion.div
          className="drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
        >
          <motion.aside
            className="drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Invoice details"
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 32, opacity: 0 }}
            transition={{ duration: 0.26, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="drawer-head">
              <div>
                <div className="drawer-eyebrow">Invoice record #{invoice.id + 1}</div>
                <h2>{invoice.company || 'Unknown vendor'}</h2>
                <div className="mono muted small">
                  {invoice.invoice_no || 'Invoice number missing'}
                </div>
              </div>
              <button className="icon-btn" onClick={onClose} aria-label="Close details">
                <X size={16} />
              </button>
            </div>

            <div className="drawer-status">
              <Pill review={invoice.review} />
              {gaps.length > 0 ? (
                <span className="pill warn">
                  <AlertCircle size={13} strokeWidth={2} />
                  {gaps.length} missing field{gaps.length > 1 ? 's' : ''}
                </span>
              ) : (
                <span className="pill ok">
                  <CheckCircle2 size={13} strokeWidth={2} />
                  All tracked fields present
                </span>
              )}
            </div>

            <div className="drawer-amounts">
              <div>
                <span className="muted small">Subtotal / Amount</span>
                <strong className="mono">{fmtMoney(invoice.amount, invoice.amountCurrency)}</strong>
              </div>
              <div>
                <span className="muted small">Grand total</span>
                <strong className="mono">
                  {fmtMoney(invoice.grand_total, invoice.grandTotalCurrency)}
                </strong>
              </div>
              <div>
                <span className="muted small">Amount due</span>
                <strong className="mono">
                  {fmtMoney(invoice.amount_due, invoice.amountDueCurrency)}
                </strong>
              </div>
              <div>
                <span className="muted small">Due date</span>
                <strong className="mono">{invoice.due_date || '—'}</strong>
              </div>
            </div>

            {invoice.review && (
              <div className="rq-reason">
                <span>
                  <AlertTriangle size={14} /> Flagged for review
                </span>
                <p>{invoice.reason || 'No review reason recorded in CSV.'}</p>
              </div>
            )}

            <div className="drawer-section">
              <h3>Raw extracted CSV values</h3>
              <div className="kv-list">
                {COLUMNS.map((col, idx) => (
                  <div className="kv" key={col}>
                    <span>
                      <code>{col}</code>
                    </span>
                    <span className="mono">{invoice.raw?.[idx] || '—'}</span>
                  </div>
                ))}
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
