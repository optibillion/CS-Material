import { useEffect, useState, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { Download, X } from 'lucide-react'
import { format } from 'date-fns'
import * as XLSX from 'xlsx'
import toast from 'react-hot-toast'

const MEDIUM_LABEL = { hindi: 'Hindi', english: 'English', both: 'Both' }

// ------------------------------------------------------------------
// Website Orders have no structured per-book quantity — books_ordered
// is free text, so the only reliable signals are "which exam levels /
// mediums / titles does this order's text mention" and the order's own
// money amount. These matching helpers are intentionally mirrored from
// WebsiteOrders.jsx (same normalizeTitle/buildTitleExamEntries/
// lineExamLevels/bookLanguage logic that was already debugged there —
// see commits fixing MP/MPPSC false positives and Hindi-medium-labeled-
// as-English) so Reports never re-introduces a bug that page already
// fixed. Because there's no real per-book qty here, Website Orders are
// reported as order counts + money only — never as a book-qty number,
// which would be fabricated precision this data can't support.
// ------------------------------------------------------------------
function normalizeTitle(line) {
  return line
    .replace(/[x×]\s*\d+\s*$/i, '')
    .replace(/[-–]?\s*qty\s*:?\s*\d+\s*$/i, '')
    .trim()
    .toLowerCase()
}
function escapeRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }
function titlePhrases(title) {
  return title.split(/[-–—]/).map(p => p.trim().toLowerCase()).filter(p => p.length >= 4)
}
function buildBookMediumMap(books) {
  const map = new Map()
  for (const b of books) {
    if (!b.title) continue
    const key = b.title.trim().toLowerCase()
    if (!map.has(key)) map.set(key, new Set())
    map.get(key).add(b.medium)
  }
  return map
}
function buildTitleExamEntries(books) {
  const map = new Map()
  for (const b of books) {
    if (!b.title || !b.exam_level) continue
    for (const phrase of titlePhrases(b.title)) {
      if (!map.has(phrase)) map.set(phrase, new Set())
      map.get(phrase).add(b.exam_level)
    }
  }
  return [...map.entries()].sort((a, b) => b[0].length - a[0].length)
}
function lineExamLevels(line, titleExamEntries) {
  const norm = normalizeTitle(line)
  for (const [phrase, levels] of titleExamEntries) {
    if (norm.includes(phrase)) return levels
  }
  return null
}
function orderExamLevels(order, titleExamEntries, examOptions) {
  const levels = new Set()
  const lines = order.books_ordered ? order.books_ordered.split('\n').filter(Boolean) : [order.product_name].filter(Boolean)
  for (const line of lines) {
    const matched = lineExamLevels(line, titleExamEntries)
    if (matched) matched.forEach(l => levels.add(l))
  }
  if (levels.size === 0 && order.product_name) {
    for (const lvl of examOptions) {
      const re = new RegExp(`\\b${escapeRegex(lvl)}\\b`, 'i')
      if (re.test(order.product_name)) levels.add(lvl)
    }
  }
  return levels
}
function orderContainsBook(order, title) {
  const norm = normalizeTitle(title)
  if (order.books_ordered) {
    return order.books_ordered.split('\n').filter(Boolean).some(line => normalizeTitle(line) === norm)
  }
  return normalizeTitle(order.product_name || '') === norm
}
function bookLanguage(line, bookMediumMap) {
  const suffixMatch = line.match(/\((Hindi|English|Both)\)\s*$/i)
  if (suffixMatch) return MEDIUM_LABEL[suffixMatch[1].toLowerCase()] || null
  const wordMatch = line.match(/\b(Hindi|English|Both)\b/i)
  if (wordMatch) return MEDIUM_LABEL[wordMatch[1].toLowerCase()] || null
  const mediums = bookMediumMap?.get(normalizeTitle(line))
  if (mediums && mediums.size === 1) return MEDIUM_LABEL[[...mediums][0]] || null
  return /[ऀ-ॿ]/.test(line) ? 'Hindi' : 'English'
}
function orderLanguages(order, bookMediumMap) {
  if (order.books_ordered) {
    return new Set(order.books_ordered.split('\n').filter(Boolean).map(line => bookLanguage(line, bookMediumMap)))
  }
  return order.product_name ? new Set([bookLanguage(order.product_name, bookMediumMap)]) : new Set()
}

// Signed allotment value — qty is already signed (negative on a return),
// so this nets correctly without any special-casing for returns.
function allotmentValue(a) {
  return (a.qty || 0) * (a.unit_mrp || 0) * (1 - (a.discount_pct || 0) / 100)
}

export default function Reports() {
  const [issuances, setIssuances] = useState([])
  const [sales, setSales] = useState([])
  const [allotments, setAllotments] = useState([])
  const [websiteOrders, setWebsiteOrders] = useState([])
  const [books, setBooks] = useState([])
  const [stock, setStock] = useState([])
  const [studentCount, setStudentCount] = useState(0)
  const [loading, setLoading] = useState(true)

  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [examFilter, setExamFilter] = useState('all')
  const [mediumFilter, setMediumFilter] = useState('all')
  const [bookFilter, setBookFilter] = useState('all')
  const [distributorFilter, setDistributorFilter] = useState('all')
  const [institutions, setInstitutions] = useState([])
  const [tab, setTab] = useState('overall')

  useEffect(() => { fetchAll() }, [])

  // Supabase/PostgREST caps a plain .select() at 1000 rows per request.
  // Issuances/allotments/website orders already exceed that, so a single
  // fetch silently drops older records — paginate via .range() until a
  // page comes back short.
  async function fetchAllRows(queryBuilderFactory) {
    const pageSize = 1000
    let rows = []
    let from = 0
    while (true) {
      const { data, error } = await queryBuilderFactory().range(from, from + pageSize - 1)
      if (error) { console.error(error); break }
      rows = rows.concat(data || [])
      if (!data || data.length < pageSize) break
      from += pageSize
    }
    return rows
  }

  async function fetchAll() {
    setLoading(true)
    const [i, s, a, w, b, st, inst, { count: sc }] = await Promise.all([
      fetchAllRows(() => supabase.from('issuances')
        .select('*, students(name, student_id), books(id, title, exam_level, medium), users!issuances_issued_by_fkey(name)')
        .order('issued_at', { ascending: false })),
      fetchAllRows(() => supabase.from('sales')
        .select('*, books(id, title, exam_level, medium), users!sales_sold_by_fkey(name)')
        .order('sold_at', { ascending: false })),
      fetchAllRows(() => supabase.from('allotments')
        .select('*, books(id, title, exam_level, medium), users!allotments_allotted_by_fkey(name)')
        .order('allotted_at', { ascending: false })),
      fetchAllRows(() => supabase.from('website_orders').select('*').order('order_date', { ascending: false })),
      supabase.from('books').select('id, title, exam_level, medium').then(r => r.data || []),
      supabase.from('stock').select('book_id, total_qty, available_qty').then(r => r.data || []),
      supabase.from('institutions').select('id, name').order('name').then(r => r.data || []),
      supabase.from('students').select('*', { count: 'exact', head: true })
    ])
    setIssuances(i || [])
    setSales(s || [])
    setAllotments(a || [])
    setWebsiteOrders(w || [])
    setBooks(b || [])
    setStock(st || [])
    setInstitutions(inst || [])
    setStudentCount(sc || 0)
    setLoading(false)
  }

  const titleExamEntries = useMemo(() => buildTitleExamEntries(books), [books])
  const bookMediumMap = useMemo(() => buildBookMediumMap(books), [books])
  const examOptions = useMemo(() => [...new Set(books.map(b => b.exam_level).filter(Boolean))].sort(), [books])
  const bookOptions = useMemo(() => books
    .filter(b => (examFilter === 'all' || b.exam_level === examFilter) && (mediumFilter === 'all' || b.medium === mediumFilter))
    .sort((a, b) => (a.title || '').localeCompare(b.title || '')), [books, examFilter, mediumFilter])

  // If the exam/medium chips change such that the currently-picked specific
  // book no longer matches, drop back to "all books" instead of silently
  // filtering everything to zero with a stale, now-invisible book filter.
  useEffect(() => {
    if (bookFilter !== 'all' && !bookOptions.some(b => b.id === bookFilter)) setBookFilter('all')
  }, [bookOptions, bookFilter])

  // Current live stock per book — summed in case a book ever has more than
  // one stock row (same assumption full_stock_reconciliation.sql makes).
  const stockByBook = useMemo(() => {
    const map = {}
    for (const s of stock) {
      if (!map[s.book_id]) map[s.book_id] = { available: 0, total: 0 }
      map[s.book_id].available += s.available_qty || 0
      map[s.book_id].total += s.total_qty || 0
    }
    return map
  }, [stock])

  // Same exam/medium/book filters, applied directly to a book row (used for
  // the current-stock summary, which isn't tied to any transaction table).
  const booksInScope = useMemo(() => books.filter(b =>
    (examFilter === 'all' || b.exam_level === examFilter) &&
    (mediumFilter === 'all' || b.medium === mediumFilter) &&
    (bookFilter === 'all' || b.id === bookFilter)
  ), [books, examFilter, mediumFilter, bookFilter])

  const stockAvailable = booksInScope.reduce((sum, b) => sum + (stockByBook[b.id]?.available || 0), 0)
  const stockTotalReceived = booksInScope.reduce((sum, b) => sum + (stockByBook[b.id]?.total || 0), 0)

  function inDateRange(dateStr) {
    const date = new Date(dateStr)
    if (dateFrom && date < new Date(dateFrom)) return false
    if (dateTo && date > new Date(dateTo + 'T23:59:59')) return false
    return true
  }

  function matchesBook(book) {
    if (!book) return examFilter === 'all' && mediumFilter === 'all' && bookFilter === 'all'
    if (examFilter !== 'all' && book.exam_level !== examFilter) return false
    if (mediumFilter !== 'all' && book.medium !== mediumFilter) return false
    if (bookFilter !== 'all' && book.id !== bookFilter) return false
    return true
  }

  function matchesWebsiteOrder(order) {
    if (bookFilter !== 'all') {
      const book = books.find(b => b.id === bookFilter)
      if (!book || !orderContainsBook(order, book.title)) return false
    }
    if (examFilter !== 'all') {
      if (!orderExamLevels(order, titleExamEntries, examOptions).has(examFilter)) return false
    }
    if (mediumFilter !== 'all') {
      const label = MEDIUM_LABEL[mediumFilter]
      if (!orderLanguages(order, bookMediumMap).has(label)) return false
    }
    return true
  }

  const filteredIssuances = issuances.filter(i => matchesBook(i.books) && inDateRange(i.issued_at))
  const filteredSales = sales.filter(s => matchesBook(s.books) && inDateRange(s.sold_at))
  // Distributor filter only applies here — sales/issuances/website orders
  // have no distributor dimension, so they stay governed by exam/medium/
  // book/date alone even while a specific distributor is picked.
  const filteredAllotments = allotments.filter(a =>
    matchesBook(a.books) && inDateRange(a.allotted_at) &&
    (distributorFilter === 'all' || a.institution_id === distributorFilter))
  const filteredWebsiteOrders = websiteOrders.filter(o => matchesWebsiteOrder(o) && o.order_date && inDateRange(o.order_date))

  const hasFilters = dateFrom || dateTo || examFilter !== 'all' || mediumFilter !== 'all' || bookFilter !== 'all' || distributorFilter !== 'all'
  function clearFilters() {
    setDateFrom(''); setDateTo(''); setExamFilter('all'); setMediumFilter('all'); setBookFilter('all'); setDistributorFilter('all')
  }

  // ---- Correct, ledger-consistent totals ----
  // Sold/Issued/Allotted below all exclude what shouldn't count (returned
  // sales, reversed issuances, previous-issuance records that never
  // deducted) the same way full_stock_reconciliation.sql does, so these
  // numbers can never "mismatch" against what Inventory shows.
  const soldQty = filteredSales.filter(s => !s.is_returned).reduce((sum, s) => sum + (s.qty || 1), 0)
  const soldReturnedQty = filteredSales.filter(s => s.is_returned).reduce((sum, s) => sum + (s.qty || 1), 0)
  const salesRevenue = filteredSales.filter(s => !s.is_returned).reduce((sum, s) => sum + (s.total_price || 0), 0)

  const issuedCount = filteredIssuances.filter(i => !i.is_previous_issuance && !i.is_reversed).length
  const issuedReversedCount = filteredIssuances.filter(i => !i.is_previous_issuance && i.is_reversed).length
  const previousIssuanceCount = filteredIssuances.filter(i => i.is_previous_issuance).length

  const allottedGivenQty = filteredAllotments.filter(a => (a.qty || 0) > 0).reduce((sum, a) => sum + a.qty, 0)
  const allottedReturnedQty = filteredAllotments.filter(a => (a.qty || 0) < 0).reduce((sum, a) => sum - a.qty, 0)
  const allottedNetQty = allottedGivenQty - allottedReturnedQty
  const allottedNetValue = filteredAllotments.reduce((sum, a) => sum + allotmentValue(a), 0)

  const websiteOrdersCount = filteredWebsiteOrders.length
  const websiteOrdersDelivered = filteredWebsiteOrders.filter(o => o.delivered).length
  const websiteOrdersRevenue = filteredWebsiteOrders.reduce((sum, o) => sum + (parseFloat(o.amount) || 0), 0)

  const totalUnitsOut = soldQty + issuedCount + allottedNetQty
  const totalMoney = salesRevenue + allottedNetValue + websiteOrdersRevenue

  // Book-wise breakdown (website orders deliberately excluded — see note
  // above the matching helpers; it has no reliable per-book quantity).
  function buildBookSummary() {
    const map = {}
    function get(book) {
      const key = book?.id || 'unknown'
      if (!map[key]) map[key] = {
        title: book?.title || 'Unknown', examLevel: book?.exam_level || '—', medium: book?.medium || '—',
        issued: 0, previousIssuance: 0, issuedReversed: 0,
        sold: 0, soldReturned: 0, revenue: 0,
        allottedGiven: 0, allottedReturned: 0, allottedValue: 0,
        available: stockByBook[key]?.available ?? null, totalIn: stockByBook[key]?.total ?? null,
      }
      return map[key]
    }
    // Seed every book in scope first — so a book with zero movement in the
    // filtered period (e.g. picking an exam level just to check its current
    // stock) still shows up with its live stock, not just an absent row.
    for (const book of booksInScope) get(book)
    for (const i of filteredIssuances) {
      const row = get(i.books)
      if (i.is_previous_issuance) row.previousIssuance += 1
      else if (i.is_reversed) row.issuedReversed += 1
      else row.issued += 1
    }
    for (const s of filteredSales) {
      const row = get(s.books)
      if (s.is_returned) row.soldReturned += (s.qty || 1)
      else { row.sold += (s.qty || 1); row.revenue += (s.total_price || 0) }
    }
    for (const a of filteredAllotments) {
      const row = get(a.books)
      if ((a.qty || 0) > 0) row.allottedGiven += a.qty
      else row.allottedReturned += -a.qty
      row.allottedValue += allotmentValue(a)
    }
    return Object.values(map)
      .map(r => ({ ...r, allottedNet: r.allottedGiven - r.allottedReturned, totalOut: r.issued + r.sold + (r.allottedGiven - r.allottedReturned) }))
      .sort((a, b) => b.totalOut - a.totalOut)
  }
  const bookSummary = buildBookSummary()

  function exportExcel() {
    const filterNote = [
      examFilter !== 'all' ? `Exam: ${examFilter}` : null,
      mediumFilter !== 'all' ? `Medium: ${MEDIUM_LABEL[mediumFilter]}` : null,
      bookFilter !== 'all' ? `Book: ${books.find(b => b.id === bookFilter)?.title || bookFilter}` : null,
      distributorFilter !== 'all' ? `Distributor: ${institutions.find(inst => inst.id === distributorFilter)?.name || distributorFilter}` : null,
      dateFrom ? `From: ${dateFrom}` : null,
      dateTo ? `To: ${dateTo}` : null,
    ].filter(Boolean).join(' · ') || 'All time, all books'

    if (tab === 'overall') {
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
        { 'Metric': 'Filters applied', 'Value': filterNote },
        { 'Metric': 'Total Students', 'Value': studentCount },
        { 'Metric': 'Sold (qty, net of returns)', 'Value': soldQty },
        { 'Metric': 'Sales Returned (qty, info only)', 'Value': soldReturnedQty },
        { 'Metric': 'Sales Revenue (₹, net of returns)', 'Value': salesRevenue },
        { 'Metric': 'Issued to Students (net of reversals)', 'Value': issuedCount },
        { 'Metric': 'Issuances Reversed (info only)', 'Value': issuedReversedCount },
        { 'Metric': 'Previous Issuances (info only, never deducted stock)', 'Value': previousIssuanceCount },
        { 'Metric': 'Allotted to Distributors — Given (gross qty)', 'Value': allottedGivenQty },
        { 'Metric': 'Allotted to Distributors — Returned (gross qty)', 'Value': allottedReturnedQty },
        { 'Metric': 'Allotted to Distributors (net qty)', 'Value': allottedNetQty },
        { 'Metric': 'Allotted to Distributors (net value, ₹)', 'Value': Math.round(allottedNetValue) },
        { 'Metric': 'Website Orders (count, matched)', 'Value': websiteOrdersCount },
        { 'Metric': 'Website Orders Delivered', 'Value': websiteOrdersDelivered },
        { 'Metric': 'Website Orders Revenue (₹)', 'Value': Math.round(websiteOrdersRevenue) },
        { 'Metric': 'Total Units Out (sold + issued + allotted net)', 'Value': totalUnitsOut },
        { 'Metric': 'Total Money (₹, sales + allotments + website)', 'Value': Math.round(totalMoney) },
        { 'Metric': 'Available Now (this scope, ignores date range)', 'Value': stockAvailable },
        { 'Metric': 'Ever Received (this scope, ignores date range)', 'Value': stockTotalReceived },
      ]), 'Summary')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bookSummary.map(b => ({
        'Book Title': b.title, 'Exam': b.examLevel, 'Medium': b.medium,
        'Issued': b.issued, 'Issued Reversed (info)': b.issuedReversed, 'Previous Issuance (info)': b.previousIssuance,
        'Sold (Qty)': b.sold, 'Sold Returned (info)': b.soldReturned, 'Sale Revenue (₹)': Math.round(b.revenue),
        'Allotted Given (gross)': b.allottedGiven, 'Allotted Returned (gross)': b.allottedReturned,
        'Allotted (net)': b.allottedNet, 'Allotment Value (₹, net)': Math.round(b.allottedValue),
        'Total Units Out': b.totalOut, 'Available Now': b.available ?? '—', 'Ever Received': b.totalIn ?? '—',
      }))), 'Book Summary')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredIssuances.map(i => ({
        'Student Name': i.students?.name, 'Student ID': i.students?.student_id, 'Book': i.books?.title,
        'Issued By': i.users?.name, 'Date': format(new Date(i.issued_at), 'dd MMM yyyy'),
        'Status': i.is_previous_issuance ? 'Previous Issuance' : i.is_reversed ? 'Reversed' : 'Active',
      }))), 'Issuances')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredSales.map(s => ({
        'Buyer': s.buyer_name, 'Phone': s.buyer_phone, 'Book': s.books?.title, 'Qty': s.qty, 'Price (₹)': s.total_price,
        'Sold By': s.users?.name, 'Date': format(new Date(s.sold_at), 'dd MMM yyyy'), 'Status': s.is_returned ? 'Returned' : 'Sold',
      }))), 'Sales')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredAllotments.map(a => ({
        'Distributor': a.institution_name, 'Contact': a.contact_person, 'Book': a.books?.title, 'Qty': a.qty,
        'Value (₹)': Math.round(allotmentValue(a)), 'Type': a.is_reversal ? 'Return' : a.type,
        'Allotted By': a.users?.name, 'Date': format(new Date(a.allotted_at), 'dd MMM yyyy'),
      }))), 'Allotments')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredWebsiteOrders.map(o => ({
        'Order ID': o.cs_order_id, 'Product': o.product_name, 'Amount (₹)': o.amount,
        'Shipped': o.shipped ? 'Yes' : 'No', 'Delivered': o.delivered ? 'Yes' : 'No',
        'Date': o.order_date ? format(new Date(o.order_date), 'dd MMM yyyy') : '—',
      }))), 'Website Orders')
      XLSX.writeFile(wb, `cs-overall-report-${format(new Date(), 'dd-MM-yyyy')}.xlsx`)
      toast.success('Overall report exported (6 sheets)')
      return
    }

    const rows = tab === 'issuances'
      ? filteredIssuances.map(i => ({
          'Student Name': i.students?.name, 'Student ID': i.students?.student_id, 'Book': i.books?.title,
          'Issued By': i.users?.name, 'Date': format(new Date(i.issued_at), 'dd MMM yyyy'),
          'Status': i.is_previous_issuance ? 'Previous Issuance' : i.is_reversed ? 'Reversed' : 'Active',
        }))
      : tab === 'sales'
      ? filteredSales.map(s => ({
          'Buyer': s.buyer_name, 'Phone': s.buyer_phone, 'Book': s.books?.title, 'Qty': s.qty, 'Price (₹)': s.total_price,
          'Sold By': s.users?.name, 'Date': format(new Date(s.sold_at), 'dd MMM yyyy'), 'Status': s.is_returned ? 'Returned' : 'Sold',
        }))
      : tab === 'allotments'
      ? filteredAllotments.map(a => ({
          'Distributor': a.institution_name, 'Contact': a.contact_person, 'Book': a.books?.title, 'Qty': a.qty,
          'Value (₹)': Math.round(allotmentValue(a)), 'Type': a.is_reversal ? 'Return' : a.type,
          'Allotted By': a.users?.name, 'Date': format(new Date(a.allotted_at), 'dd MMM yyyy'),
        }))
      : filteredWebsiteOrders.map(o => ({
          'Order ID': o.cs_order_id, 'Product': o.product_name, 'Amount (₹)': o.amount,
          'Shipped': o.shipped ? 'Yes' : 'No', 'Delivered': o.delivered ? 'Yes' : 'No',
          'Date': o.order_date ? format(new Date(o.order_date), 'dd MMM yyyy') : '—',
        }))

    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, tab)
    XLSX.writeFile(wb, `cs-${tab}-${format(new Date(), 'dd-MM-yyyy')}.xlsx`)
    toast.success('Exported successfully')
  }

  const TABS = [
    { key: 'overall', label: 'Overall' },
    { key: 'issuances', label: `Issuances (${filteredIssuances.length})` },
    { key: 'sales', label: `Sales (${filteredSales.length})` },
    { key: 'allotments', label: `Allotments (${filteredAllotments.length})` },
    { key: 'website', label: `Website Orders (${filteredWebsiteOrders.length})` },
  ]

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-white text-2xl font-bold">Reports</h1>
          <p className="text-[#6b7280] text-sm mt-0.5">Sales, issuances, distributor allotments & website orders — quantities and money, any combination of filters</p>
        </div>
        <button onClick={exportExcel} disabled={loading}
          className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-all">
          <Download size={16} /> {tab === 'overall' ? 'Export All (6 sheets)' : 'Export Excel'}
        </button>
      </div>

      {loading && (
        <div className="flex items-center gap-2 bg-[#1a1a2e] border border-[#2a2a45] rounded-xl px-4 py-3 text-sm text-[#9ca3af]">
          <div className="w-4 h-4 border-2 border-[#bd0a0a] border-t-transparent rounded-full animate-spin flex-shrink-0" />
          Loading full history — issuances, sales, allotments and website orders (this can take a few seconds)…
        </div>
      )}

      {/* Filters — exam level, medium, specific book, distributor, date range — all combinable */}
      <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap gap-4">
          <div>
            <label className="text-[#9ca3af] text-xs mb-1 block">From</label>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              className="bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#bd0a0a]" />
          </div>
          <div>
            <label className="text-[#9ca3af] text-xs mb-1 block">To</label>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              className="bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#bd0a0a]" />
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="text-[#9ca3af] text-xs mb-1 block">Specific Book</label>
            <select value={bookFilter} onChange={e => setBookFilter(e.target.value)}
              className="w-full bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#bd0a0a]">
              <option value="all">All books</option>
              {bookOptions.map(b => <option key={b.id} value={b.id}>{b.title} {b.medium ? `(${MEDIUM_LABEL[b.medium] || b.medium})` : ''}</option>)}
            </select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="text-[#9ca3af] text-xs mb-1 block">Distributor</label>
            <select value={distributorFilter} onChange={e => setDistributorFilter(e.target.value)}
              className="w-full bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#bd0a0a]">
              <option value="all">All distributors</option>
              {institutions.map(inst => <option key={inst.id} value={inst.id}>{inst.name}</option>)}
            </select>
            <p className="text-[#6b7280] text-[10px] mt-1">Only narrows Allotments — sales/issuances have no distributor</p>
          </div>
          {hasFilters && (
            <button onClick={clearFilters}
              className="flex items-center gap-1 text-[#6b7280] hover:text-white text-sm mt-5 transition-colors">
              <X size={14} /> Clear filters
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[#6b7280] text-xs mr-1">Exam:</span>
          {['all', ...examOptions].map(lvl => (
            <button key={lvl} onClick={() => setExamFilter(lvl)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${examFilter === lvl ? 'bg-[#bd0a0a] border-[#bd0a0a] text-white' : 'bg-[#12121f] border-[#2a2a45] text-[#9ca3af] hover:text-white'}`}>
              {lvl === 'all' ? 'All' : lvl}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[#6b7280] text-xs mr-1">Medium:</span>
          {['all', 'hindi', 'english', 'both'].map(m => (
            <button key={m} onClick={() => setMediumFilter(m)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${mediumFilter === m ? 'bg-[#bd0a0a] border-[#bd0a0a] text-white' : 'bg-[#12121f] border-[#2a2a45] text-[#9ca3af] hover:text-white'}`}>
              {m === 'all' ? 'All' : MEDIUM_LABEL[m]}
            </button>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${tab === t.key ? 'bg-[#bd0a0a] text-white' : 'bg-[#1a1a2e] border border-[#2a2a45] text-[#9ca3af] hover:text-white'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Overall tab */}
      {tab === 'overall' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Sold (qty)', value: soldQty, sub: soldReturnedQty ? `${soldReturnedQty} returned` : null, color: 'text-purple-400' },
              { label: 'Sales Revenue', value: `₹${Math.round(salesRevenue).toLocaleString()}`, color: 'text-[#f0a500]' },
              { label: 'Issued to Students', value: issuedCount, sub: previousIssuanceCount ? `+${previousIssuanceCount} previous (no deduct)` : null, color: 'text-red-400' },
              { label: 'Total Students', value: studentCount, color: 'text-blue-400' },
              { label: 'Allotted to Distributors (net)', value: allottedNetQty, sub: `${allottedGivenQty} given · ${allottedReturnedQty} returned`, color: 'text-orange-400' },
              { label: 'Distributor Value (net)', value: `₹${Math.round(allottedNetValue).toLocaleString()}`, color: 'text-orange-300' },
              { label: 'Website Orders', value: websiteOrdersCount, sub: `${websiteOrdersDelivered} delivered`, color: 'text-cyan-400' },
              { label: 'Website Revenue', value: `₹${Math.round(websiteOrdersRevenue).toLocaleString()}`, color: 'text-cyan-300' },
            ].map(stat => (
              <div key={stat.label} className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
                <p className="text-[#6b7280] text-xs mb-1">{stat.label}</p>
                <p className={`text-2xl font-bold ${stat.color}`}>{loading ? '—' : stat.value}</p>
                {stat.sub && <p className="text-[#6b7280] text-xs mt-1">{stat.sub}</p>}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
              <p className="text-[#6b7280] text-xs mb-1">Total Units Out</p>
              <p className="text-white text-2xl font-bold">{loading ? '—' : totalUnitsOut}</p>
              <p className="text-[#6b7280] text-xs mt-1">sold + issued + allotted (net) — excludes previous issuances</p>
            </div>
            <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
              <p className="text-[#6b7280] text-xs mb-1">Total Money</p>
              <p className="text-emerald-400 text-2xl font-bold">{loading ? '—' : `₹${Math.round(totalMoney).toLocaleString()}`}</p>
              <p className="text-[#6b7280] text-xs mt-1">sales + distributor value (net) + website orders</p>
            </div>
            <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
              <p className="text-[#6b7280] text-xs mb-1">Available Now (this scope)</p>
              <p className={`text-2xl font-bold ${stockAvailable < 0 ? 'text-purple-400' : 'text-white'}`}>{loading ? '—' : stockAvailable}</p>
              <p className="text-[#6b7280] text-xs mt-1">live Inventory total for {booksInScope.length} book{booksInScope.length === 1 ? '' : 's'} matching Exam/Medium/Book — ignores date range</p>
            </div>
            <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
              <p className="text-[#6b7280] text-xs mb-1">Ever Received (this scope)</p>
              <p className="text-blue-300 text-2xl font-bold">{loading ? '—' : stockTotalReceived}</p>
              <p className="text-[#6b7280] text-xs mt-1">total_qty across the same book set</p>
            </div>
          </div>

          <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl overflow-hidden overflow-x-auto">
            <div className="px-5 py-4 border-b border-[#2a2a45]">
              <p className="text-white font-semibold text-sm">Book-wise Breakdown</p>
              <p className="text-[#6b7280] text-xs mt-0.5">Matches current filters. Website Orders aren't broken down per book here — that data has no reliable per-book quantity (see Website Orders tab for the order-level numbers).</p>
            </div>
            <table className="w-full min-w-[960px]">
              <thead>
                <tr className="border-b border-[#2a2a45]">
                  {['BOOK', 'ISSUED', 'SOLD', 'REVENUE', 'ALLOTTED (NET)', 'ALLOT. RETURNS', 'DISTRIBUTOR VALUE', 'TOTAL OUT', 'AVAILABLE NOW', 'EVER RECEIVED'].map(h => (
                    <th key={h} className="text-left text-[#6b7280] text-xs font-medium px-5 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a2a45]">
                {loading ? [...Array(5)].map((_, i) => (
                  <tr key={i}>{[...Array(10)].map((_, j) => (<td key={j} className="px-5 py-3"><div className="h-4 bg-[#2a2a45] rounded animate-pulse" /></td>))}</tr>
                )) : bookSummary.length === 0 ? (
                  <tr><td colSpan={10} className="text-center text-[#6b7280] py-10 text-sm">No data for the selected filters</td></tr>
                ) : bookSummary.map((b, idx) => (
                  <tr key={idx} className="hover:bg-[#12121f] transition-colors">
                    <td className="px-5 py-3 text-white text-sm font-medium">{b.title}</td>
                    <td className="px-5 py-3 text-red-400 text-sm font-semibold">{b.issued}</td>
                    <td className="px-5 py-3 text-purple-400 text-sm font-semibold">{b.sold}</td>
                    <td className="px-5 py-3 text-[#f0a500] text-sm font-medium">{b.revenue > 0 ? `₹${Math.round(b.revenue).toLocaleString()}` : '—'}</td>
                    <td className="px-5 py-3 text-orange-400 text-sm font-semibold">{b.allottedNet}</td>
                    <td className="px-5 py-3 text-teal-400 text-sm font-semibold">{b.allottedReturned || '—'}</td>
                    <td className="px-5 py-3 text-orange-300 text-sm font-medium">{b.allottedValue !== 0 ? `₹${Math.round(b.allottedValue).toLocaleString()}` : '—'}</td>
                    <td className="px-5 py-3 text-white text-sm font-bold">{b.totalOut}</td>
                    <td className={`px-5 py-3 text-sm font-semibold ${b.available == null ? 'text-[#6b7280]' : b.available < 0 ? 'text-purple-400' : 'text-emerald-400'}`}>{b.available ?? '—'}</td>
                    <td className="px-5 py-3 text-blue-300 text-sm">{b.totalIn ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mob-cards space-y-3">
            {bookSummary.map((b, idx) => (
              <div key={idx} className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
                <p className="text-white font-semibold text-sm mb-3">{b.title}</p>
                <div className="grid grid-cols-3 gap-3 mb-2">
                  <div><p className="text-[#6b7280] text-xs">Issued</p><p className="text-red-400 font-bold text-lg">{b.issued}</p></div>
                  <div><p className="text-[#6b7280] text-xs">Sold</p><p className="text-purple-400 font-bold text-lg">{b.sold}</p></div>
                  <div><p className="text-[#6b7280] text-xs">Allotted</p><p className="text-orange-400 font-bold text-lg">{b.allottedNet}</p></div>
                </div>
                <div className="flex items-center justify-between border-t border-[#2a2a45] pt-2">
                  <span className="text-[#6b7280] text-xs">Total out</span>
                  <span className="text-white font-bold">{b.totalOut}</span>
                </div>
                {b.revenue > 0 && (
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-[#6b7280] text-xs">Revenue</span>
                    <span className="text-[#f0a500] font-semibold text-sm">₹{Math.round(b.revenue).toLocaleString()}</span>
                  </div>
                )}
                {b.allottedValue !== 0 && (
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-[#6b7280] text-xs">Distributor value</span>
                    <span className="text-orange-300 font-semibold text-sm">₹{Math.round(b.allottedValue).toLocaleString()}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Issuances tab */}
      {tab === 'issuances' && (
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl overflow-hidden overflow-x-auto">
          <table className="w-full min-w-[600px]">
            <thead>
              <tr className="border-b border-[#2a2a45]">
                {['STUDENT', 'BOOK', 'ISSUED BY', 'DATE', 'STATUS'].map(h => (
                  <th key={h} className="text-left text-[#6b7280] text-xs font-medium px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a2a45]">
              {loading ? [...Array(5)].map((_, i) => (
                <tr key={i}>{[...Array(5)].map((_, j) => (<td key={j} className="px-5 py-3"><div className="h-4 bg-[#2a2a45] rounded animate-pulse" /></td>))}</tr>
              )) : filteredIssuances.length === 0 ? (
                <tr><td colSpan={5} className="text-center text-[#6b7280] py-10 text-sm">No records</td></tr>
              ) : filteredIssuances.map(i => (
                <tr key={i.id} className="hover:bg-[#12121f] transition-colors">
                  <td className="px-5 py-3"><p className="text-white text-sm font-medium">{i.students?.name}</p><p className="text-[#6b7280] text-xs">{i.students?.student_id}</p></td>
                  <td className="px-5 py-3 text-[#9ca3af] text-sm">{i.books?.title}</td>
                  <td className="px-5 py-3 text-[#9ca3af] text-sm">{i.users?.name}</td>
                  <td className="px-5 py-3 text-[#9ca3af] text-sm">{format(new Date(i.issued_at), 'dd MMM yy')}</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full border ${i.is_previous_issuance ? 'bg-[#f0a500]/20 text-[#f0a500] border-[#f0a500]/30' : i.is_reversed ? 'bg-red-500/20 text-red-400 border-red-500/30' : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'}`}>
                      {i.is_previous_issuance ? 'Previous Issuance' : i.is_reversed ? 'Reversed' : 'Active'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Sales tab */}
      {tab === 'sales' && (
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl overflow-hidden overflow-x-auto">
          <table className="w-full min-w-[600px]">
            <thead>
              <tr className="border-b border-[#2a2a45]">
                {['BUYER', 'BOOK', 'QTY', 'PRICE', 'SOLD BY', 'DATE', 'STATUS'].map(h => (
                  <th key={h} className="text-left text-[#6b7280] text-xs font-medium px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a2a45]">
              {loading ? [...Array(4)].map((_, i) => (
                <tr key={i}>{[...Array(7)].map((_, j) => (<td key={j} className="px-5 py-3"><div className="h-4 bg-[#2a2a45] rounded animate-pulse" /></td>))}</tr>
              )) : filteredSales.length === 0 ? (
                <tr><td colSpan={7} className="text-center text-[#6b7280] py-10 text-sm">No records</td></tr>
              ) : filteredSales.map(s => (
                <tr key={s.id} className="hover:bg-[#12121f] transition-colors">
                  <td className="px-5 py-3"><p className="text-white text-sm font-medium">{s.buyer_name}</p><p className="text-[#6b7280] text-xs">{s.buyer_phone}</p></td>
                  <td className="px-5 py-3 text-[#9ca3af] text-sm">{s.books?.title}</td>
                  <td className="px-5 py-3 text-white text-sm">{s.qty}</td>
                  <td className="px-5 py-3 text-[#f0a500] text-sm font-medium">₹{s.total_price}</td>
                  <td className="px-5 py-3 text-[#9ca3af] text-sm">{s.users?.name || '—'}</td>
                  <td className="px-5 py-3 text-[#9ca3af] text-sm">{format(new Date(s.sold_at), 'dd MMM yy')}</td>
                  <td className="px-5 py-3"><span className={`text-xs px-2 py-0.5 rounded-full border ${s.is_returned ? 'bg-red-500/20 text-red-400 border-red-500/30' : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'}`}>{s.is_returned ? 'Returned' : 'Sold'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Allotments tab */}
      {tab === 'allotments' && (
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl overflow-hidden overflow-x-auto">
          <table className="w-full min-w-[700px]">
            <thead>
              <tr className="border-b border-[#2a2a45]">
                {['INSTITUTION', 'BOOK', 'QTY', 'VALUE', 'TYPE', 'ALLOTTED BY', 'DATE'].map(h => (
                  <th key={h} className="text-left text-[#6b7280] text-xs font-medium px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a2a45]">
              {loading ? [...Array(4)].map((_, i) => (
                <tr key={i}>{[...Array(7)].map((_, j) => (<td key={j} className="px-5 py-3"><div className="h-4 bg-[#2a2a45] rounded animate-pulse" /></td>))}</tr>
              )) : filteredAllotments.length === 0 ? (
                <tr><td colSpan={7} className="text-center text-[#6b7280] py-10 text-sm">No records</td></tr>
              ) : filteredAllotments.map(a => (
                <tr key={a.id} className="hover:bg-[#12121f] transition-colors">
                  <td className="px-5 py-3"><p className="text-white text-sm font-medium">{a.institution_name}</p><p className="text-[#6b7280] text-xs">{a.contact_person}</p></td>
                  <td className="px-5 py-3 text-[#9ca3af] text-sm">{a.books?.title}</td>
                  <td className={`px-5 py-3 text-sm font-semibold ${a.is_reversal ? 'text-red-400' : 'text-white'}`}>{a.qty}</td>
                  <td className="px-5 py-3 text-orange-300 text-sm">₹{Math.round(allotmentValue(a)).toLocaleString()}</td>
                  <td className="px-5 py-3">
                    {a.is_reversal ? (
                      <span className="text-xs px-2 py-0.5 rounded-full border font-medium bg-red-500/20 text-red-400 border-red-500/30">return</span>
                    ) : (
                      <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${a.type === 'external' ? 'bg-orange-500/20 text-orange-400 border-orange-500/30' : 'bg-blue-500/20 text-blue-400 border-blue-500/30'}`}>{a.type}</span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-[#9ca3af] text-sm">{a.users?.name || '—'}</td>
                  <td className="px-5 py-3 text-[#9ca3af] text-sm">{format(new Date(a.allotted_at), 'dd MMM yy')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Website Orders tab */}
      {tab === 'website' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
              <p className="text-[#6b7280] text-xs mb-1">Matching Orders</p>
              <p className="text-cyan-400 text-2xl font-bold">{filteredWebsiteOrders.length}</p>
            </div>
            <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
              <p className="text-[#6b7280] text-xs mb-1">Delivered</p>
              <p className="text-emerald-400 text-2xl font-bold">{websiteOrdersDelivered}</p>
            </div>
            <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
              <p className="text-[#6b7280] text-xs mb-1">Revenue</p>
              <p className="text-[#f0a500] text-2xl font-bold">₹{Math.round(websiteOrdersRevenue).toLocaleString()}</p>
            </div>
          </div>
          <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl overflow-hidden overflow-x-auto">
            <table className="w-full min-w-[600px]">
              <thead>
                <tr className="border-b border-[#2a2a45]">
                  {['ORDER', 'PRODUCT', 'AMOUNT', 'STATUS', 'DATE'].map(h => (
                    <th key={h} className="text-left text-[#6b7280] text-xs font-medium px-5 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a2a45]">
                {loading ? [...Array(4)].map((_, i) => (
                  <tr key={i}>{[...Array(5)].map((_, j) => (<td key={j} className="px-5 py-3"><div className="h-4 bg-[#2a2a45] rounded animate-pulse" /></td>))}</tr>
                )) : filteredWebsiteOrders.length === 0 ? (
                  <tr><td colSpan={5} className="text-center text-[#6b7280] py-10 text-sm">No records</td></tr>
                ) : filteredWebsiteOrders.map(o => (
                  <tr key={o.id} className="hover:bg-[#12121f] transition-colors">
                    <td className="px-5 py-3 text-white text-sm font-medium">{o.cs_order_id || '—'}</td>
                    <td className="px-5 py-3 text-[#9ca3af] text-sm">{o.product_name}</td>
                    <td className="px-5 py-3 text-[#f0a500] text-sm font-medium">{o.amount != null ? `₹${Number(o.amount).toLocaleString('en-IN')}` : '—'}</td>
                    <td className="px-5 py-3"><span className={`text-xs px-2 py-0.5 rounded-full border ${o.delivered ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : o.shipped ? 'bg-blue-500/20 text-blue-400 border-blue-500/30' : 'bg-orange-500/20 text-orange-400 border-orange-500/30'}`}>{o.delivered ? 'Delivered' : o.shipped ? 'Shipped' : 'New'}</span></td>
                    <td className="px-5 py-3 text-[#9ca3af] text-sm">{o.order_date ? format(new Date(o.order_date), 'dd MMM yy') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
