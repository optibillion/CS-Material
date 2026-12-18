import { useEffect, useState, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { Search, MapPin, Phone, Package, X, CreditCard, User, Truck, CheckSquare, Square, Trash2, Pencil } from 'lucide-react'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import { useAuthStore } from '../../store/authStore'

function safeFormat(dateStr, fmt) {
  if (!dateStr) return '—'
  const d = new Date(dateStr)
  return isNaN(d.getTime()) ? '—' : format(d, fmt)
}

// order_date/created_at come back as UTC timestamptz strings — slicing the
// raw string truncates in UTC, which in IST (UTC+5:30) shifts anything from
// 00:00-05:29 local into the previous calendar day. Convert to a real local
// Date first so "Today" and date-range filters match the admin's calendar day.
function safeLocalDate(dateStr) {
  if (!dateStr) return null
  const d = new Date(dateStr)
  return isNaN(d.getTime()) ? null : format(d, 'yyyy-MM-dd')
}

const MEDIUM_LABEL = { hindi: 'Hindi', english: 'English', both: 'Both' }

function normalizeTitle(line) {
  return line
    .replace(/[x×]\s*\d+\s*$/i, '')
    .replace(/[-–]?\s*qty\s*:?\s*\d+\s*$/i, '')
    .trim()
    .toLowerCase()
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

function escapeRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

// A catalog title is usually "<Hindi phrase> - <English phrase>" (or just
// one language) — split on the dash so a checkout line only needs to
// contain whichever half it actually carries. Real "Build Your Own Bundle"
// lines look like "Prelims Unit 1 — संकल्पना एवं विचार": a website-added
// label in front of just the Hindi half, missing the catalog's English
// suffix entirely — so neither exact equality nor "starts with the full
// title" can ever match it. Phrases shorter than 4 chars are dropped so a
// stray short fragment can't collide with something unrelated.
function titlePhrases(title) {
  return title.split(/[-–—]/).map(p => p.trim().toLowerCase()).filter(p => p.length >= 4)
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
  // Longest phrase first, so a more specific/longer phrase wins before a
  // shorter one that happens to also be contained in the line.
  return [...map.entries()].sort((a, b) => b[0].length - a[0].length)
}

// Whole-title containment (not a loose keyword scan) keeps this specific
// enough to avoid the old bug — "MP" matching inside unrelated Prelims/Mains
// book titles whose subject matter happens to be about Madhya Pradesh.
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
  // Single-SKU orders ("MP ki Geeta — Hindi Medium (Pre-Order)", "MPPSC
  // Prelims Hindi Medium Book Set") carry no books_ordered breakdown at all —
  // product_name IS the only signal, and it's a short, deliberately-chosen
  // checkout label rather than long free-text book content, so a plain
  // word-boundary keyword match is safe here (unlike scanning book titles,
  // which is what caused the original false positives).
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
  // The order line itself often carries an explicit "(Hindi)" / "(English)" /
  // "(Both)" suffix recorded at checkout — trust that first, since it's more
  // reliable than guessing (a line like "... (Hindi)" is plain-script English
  // text describing a Hindi book, which would otherwise fool script detection).
  const suffixMatch = line.match(/\((Hindi|English|Both)\)\s*$/i)
  if (suffixMatch) {
    return MEDIUM_LABEL[suffixMatch[1].toLowerCase()] || null
  }
  // Many checkout lines spell the medium out as a plain word instead of a
  // parenthesized suffix — "MP ki Geeta — Hindi Medium", "MPPSC Prelims
  // Hindi Medium Book Set". That's still Latin-script text, so without this
  // check it falls through to script detection below and gets misread as
  // English even though the line is explicitly labeled Hindi.
  const wordMatch = line.match(/\b(Hindi|English|Both)\b/i)
  if (wordMatch) {
    return MEDIUM_LABEL[wordMatch[1].toLowerCase()] || null
  }
  const mediums = bookMediumMap?.get(normalizeTitle(line))
  if (mediums && mediums.size === 1) {
    return MEDIUM_LABEL[[...mediums][0]] || null
  }
  // No unique match in the books table (new/renamed title, or same title used
  // for both mediums) — fall back to script detection on the line itself.
  return /[ऀ-ॿ]/.test(line) ? 'Hindi' : 'English'
}

function orderLanguages(order, bookMediumMap) {
  if (order.books_ordered) {
    return new Set(order.books_ordered.split('\n').filter(Boolean).map(line => bookLanguage(line, bookMediumMap)))
  }
  return order.product_name ? new Set([bookLanguage(order.product_name, bookMediumMap)]) : new Set()
}

function LanguageBadge({ lang }) {
  const cls = lang === 'Hindi'
    ? 'bg-[#bd0a0a]/20 text-red-400 border-[#bd0a0a]/30'
    : lang === 'Both'
    ? 'bg-teal-500/20 text-teal-400 border-teal-500/30'
    : 'bg-[#f0a500]/20 text-[#f0a500] border-[#f0a500]/30'
  return <span className={`text-[10px] px-1.5 py-0.5 rounded-full border font-medium flex-shrink-0 ${cls}`}>{lang}</span>
}

function fulfillmentStage(o) {
  if (o.delivered) return 2
  if (o.shipped) return 1
  return 0
}

function FulfillmentBadge({ order }) {
  const stage = fulfillmentStage(order)
  const meta = stage === 2
    ? { label: 'Delivered', cls: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' }
    : stage === 1
    ? { label: 'Shipped', cls: 'bg-blue-500/20 text-blue-400 border-blue-500/30' }
    : { label: 'New', cls: 'bg-orange-500/20 text-orange-400 border-orange-500/30' }
  return <span className={`text-xs px-2 py-0.5 rounded-full border font-medium whitespace-nowrap ${meta.cls}`}>{meta.label}</span>
}

function Section({ icon: Icon, label, children }) {
  return (
    <div className="mt-4 pt-4 border-t border-[#2a2a45] first:mt-0 first:pt-0 first:border-t-0">
      <div className="flex items-center gap-1.5 mb-2">
        <Icon size={12} className="text-[#6b7280]" />
        <p className="text-[#6b7280] text-[10px] font-semibold uppercase tracking-wide">{label}</p>
      </div>
      {children}
    </div>
  )
}

function Field({ label, value }) {
  if (!value) return null
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <span className="text-[#6b7280] text-xs flex-shrink-0">{label}</span>
      <span className="text-[#e5e7eb] text-xs text-right break-words">{value}</span>
    </div>
  )
}

const EDIT_FIELDS = [
  { key: 'buyer_name', label: 'Naam / Name' },
  { key: 'phone', label: 'Mobile' },
  { key: 'email', label: 'Email' },
  { key: 'house', label: 'House / Flat / Building' },
  { key: 'locality', label: 'Colony / Locality' },
  { key: 'city', label: 'City / Tehsil' },
  { key: 'district', label: 'District / Zila' },
  { key: 'state', label: 'State / Rajya' },
  { key: 'pincode', label: 'Pincode' },
  { key: 'amount', label: 'Amount', numeric: true },
  { key: 'status', label: 'Payment Status' },
  { key: 'product_name', label: 'Product' },
  { key: 'razorpay_order_id', label: 'Razorpay Order ID' },
  { key: 'razorpay_payment_id', label: 'Payment ID' },
]

function OrderEditModal({ order, onClose, onSave }) {
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!order) { setForm(null); return }
    const init = {}
    for (const f of EDIT_FIELDS) init[f.key] = order[f.key] ?? ''
    setForm(init)
  }, [order?.id])

  if (!order || !form) return null

  async function handleSave() {
    setSaving(true)
    const ok = await onSave(order, form)
    setSaving(false)
    if (ok) onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[70] px-4" onClick={onClose}>
      <div
        className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl w-full max-w-lg max-h-[85vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#2a2a45] flex-shrink-0">
          <h2 className="text-white font-bold text-lg">Edit Order #{order.cs_order_id}</h2>
          <button onClick={onClose} className="text-[#6b7280] hover:text-white p-1"><X size={18} /></button>
        </div>

        <div className="px-6 py-5 overflow-y-auto space-y-3">
          {EDIT_FIELDS.map(f => (
            <div key={f.key}>
              <label className="text-[#6b7280] text-[10px] font-semibold uppercase tracking-wide">{f.label}</label>
              <input
                type={f.numeric ? 'number' : 'text'}
                value={form[f.key]}
                onChange={e => setForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                className="w-full mt-1 bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#bd0a0a] placeholder-[#4b5563]"
              />
            </div>
          ))}
        </div>

        <div className="flex gap-3 px-6 py-4 border-t border-[#2a2a45] flex-shrink-0">
          <button onClick={onClose} disabled={saving}
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#2a2a45] hover:bg-[#3a3a55] text-white text-sm font-medium transition-all disabled:opacity-50">
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#bd0a0a] hover:bg-[#a00909] text-white text-sm font-semibold transition-all disabled:opacity-50">
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  )
}

function OrderDetailModal({ order, onClose, onShip, onUnship, onDeliver, onDeleteRequest, onEditRequest, onUpdateAwb, readOnly, canEdit, bookMediumMap }) {
  const [awbInput, setAwbInput] = useState('')
  const [showAwbInput, setShowAwbInput] = useState(false)
  const [editingAwb, setEditingAwb] = useState(false)

  useEffect(() => { setAwbInput(''); setShowAwbInput(false); setEditingAwb(false) }, [order?.id])

  if (!order) return null

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4" onClick={onClose}>
      <div
        className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl w-full max-w-lg max-h-[85vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between px-6 py-5 border-b border-[#2a2a45] flex-shrink-0">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-white font-bold text-lg">#{order.cs_order_id}</h2>
              <FulfillmentBadge order={order} />
            </div>
            <p className="text-[#6b7280] text-xs mt-1">{safeFormat(order.order_date, 'dd MMM yyyy, hh:mm a')}</p>
          </div>
          <div className="flex items-start gap-3">
            {order.amount != null && <span className="text-[#f0a500] font-bold text-xl">₹{Number(order.amount).toLocaleString('en-IN')}</span>}
            {canEdit && (
              <button onClick={() => onEditRequest(order)} title="Edit order details" className="text-[#6b7280] hover:text-white p-1 -mt-1">
                <Pencil size={16} />
              </button>
            )}
            <button onClick={onClose} className="text-[#6b7280] hover:text-white p-1 -mt-1"><X size={18} /></button>
          </div>
        </div>

        <div className="px-6 py-5 overflow-y-auto space-y-0">
          <Section icon={Truck} label="Fulfillment">
            <div className="space-y-3">
              {order.shipped ? (
                <div className="flex items-start gap-2">
                  <CheckSquare size={16} className="text-emerald-400 flex-shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm font-medium">Shipped</p>
                    {editingAwb ? (
                      <div className="flex gap-2 mt-1.5">
                        <input value={awbInput} onChange={e => setAwbInput(e.target.value)} placeholder="AWB number or tracking link" autoFocus
                          onKeyDown={e => { if (e.key === 'Enter') { onUpdateAwb(order, awbInput); setEditingAwb(false) } if (e.key === 'Escape') setEditingAwb(false) }}
                          className="flex-1 bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-1.5 text-white text-xs focus:outline-none focus:border-[#bd0a0a] placeholder-[#4b5563]" />
                        <button onClick={() => { onUpdateAwb(order, awbInput); setEditingAwb(false) }}
                          className="px-3 py-1.5 rounded-lg bg-[#bd0a0a] hover:bg-[#a00909] text-white text-xs font-semibold transition-all">
                          Save
                        </button>
                      </div>
                    ) : (
                      <p className="text-[#6b7280] text-xs mt-0.5 break-all">
                        AWB / Tracking: <span className="text-[#9ca3af] font-mono">{order.shipped_awb || '—'}</span>
                        {!readOnly && (
                          <>
                            {' · '}
                            <button onClick={() => { setAwbInput(order.shipped_awb || ''); setEditingAwb(true) }} className="text-[#6b7280] hover:text-white underline">
                              {order.shipped_awb ? 'Edit' : 'Add AWB'}
                            </button>
                          </>
                        )}
                      </p>
                    )}
                    <p className="text-[#4b5563] text-xs mt-0.5">
                      {safeFormat(order.shipped_at, 'dd MMM yyyy, hh:mm a')}
                      {!readOnly && (
                        <>
                          {' · '}
                          <button onClick={() => onUnship(order)} className="text-[#6b7280] hover:text-red-400 underline">Undo</button>
                        </>
                      )}
                    </p>
                  </div>
                </div>
              ) : readOnly ? (
                <p className="text-[#9ca3af] text-sm">Not shipped yet</p>
              ) : (
                <div>
                  <button onClick={() => setShowAwbInput(true)}
                    className="flex items-center gap-2 text-sm text-[#9ca3af] hover:text-white transition-colors">
                    <Square size={16} /> Mark as Shipped
                  </button>
                  {showAwbInput && (
                    <div className="ml-6 mt-2">
                      <div className="flex gap-2">
                        <input value={awbInput} onChange={e => setAwbInput(e.target.value)} placeholder="AWB number or tracking link (optional)" autoFocus
                          onKeyDown={e => { if (e.key === 'Enter') onShip(order, awbInput) }}
                          className="flex-1 bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-1.5 text-white text-xs focus:outline-none focus:border-[#bd0a0a] placeholder-[#4b5563]" />
                        <button onClick={() => onShip(order, awbInput)}
                          className="px-3 py-1.5 rounded-lg bg-[#bd0a0a] hover:bg-[#a00909] text-white text-xs font-semibold transition-all">
                          Confirm
                        </button>
                      </div>
                      <p className="text-[#4b5563] text-xs mt-1">AWB isn't required to ship — add it now or later, whenever you have it.</p>
                    </div>
                  )}
                </div>
              )}

              {order.shipped && (
                readOnly ? (
                  <div className="flex items-center gap-2 text-sm">
                    {order.delivered ? <CheckSquare size={16} className="text-blue-400 flex-shrink-0" /> : <Square size={16} className="text-[#9ca3af] flex-shrink-0" />}
                    <span className={order.delivered ? 'text-white font-medium' : 'text-[#9ca3af]'}>Delivered</span>
                    {order.delivered && order.delivered_at && <span className="text-[#4b5563] text-xs">· {safeFormat(order.delivered_at, 'dd MMM yyyy, hh:mm a')}</span>}
                  </div>
                ) : (
                  <button onClick={() => onDeliver(order, !order.delivered)}
                    className="flex items-center gap-2 text-sm transition-colors">
                    {order.delivered ? <CheckSquare size={16} className="text-blue-400 flex-shrink-0" /> : <Square size={16} className="text-[#9ca3af] flex-shrink-0" />}
                    <span className={order.delivered ? 'text-white font-medium' : 'text-[#9ca3af]'}>Delivered</span>
                    {order.delivered && order.delivered_at && <span className="text-[#4b5563] text-xs">· {safeFormat(order.delivered_at, 'dd MMM yyyy, hh:mm a')}</span>}
                  </button>
                )
              )}
            </div>
          </Section>

          <Section icon={Package} label="Product">
            <p className="text-white text-sm font-medium leading-snug">{order.product_name}</p>
          </Section>

          {order.books_ordered && (
            <Section icon={Package} label="Books Ordered">
              <div className="bg-[#12121f] border border-[#2a2a45] rounded-lg p-3 space-y-1.5">
                {order.books_ordered.split('\n').filter(Boolean).map((line, i) => (
                  <div key={i} className="flex items-start justify-between gap-2">
                    <p className="text-[#9ca3af] text-xs leading-relaxed">{line}</p>
                    <LanguageBadge lang={bookLanguage(line, bookMediumMap)} />
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section icon={User} label="Customer">
            <div className="divide-y divide-[#2a2a45]/60">
              <Field label="Naam / Name" value={order.buyer_name} />
              <Field label="Mobile" value={order.phone} />
              <Field label="Email" value={order.email} />
            </div>
          </Section>

          <Section icon={MapPin} label="Shipping Address">
            <div className="divide-y divide-[#2a2a45]/60">
              <Field label="House / Flat / Building" value={order.house} />
              <Field label="Colony / Locality" value={order.locality} />
              <Field label="City / Tehsil" value={order.city} />
              <Field label="District / Zila" value={order.district} />
              <Field label="State / Rajya" value={order.state} />
              <Field label="Pincode" value={order.pincode} />
            </div>
          </Section>

          <Section icon={CreditCard} label="Payment">
            <div className="divide-y divide-[#2a2a45]/60">
              <Field label="Amount" value={order.amount != null ? `₹${Number(order.amount).toLocaleString('en-IN')}` : null} />
              <Field label="Payment Status" value={order.status || 'PAID'} />
              <Field label="Razorpay Order ID" value={order.razorpay_order_id} />
              <Field label="Payment ID" value={order.razorpay_payment_id} />
            </div>
          </Section>

          {!readOnly && (
            <div className="mt-4 pt-4 border-t border-[#2a2a45]">
              <button onClick={() => onDeleteRequest(order)}
                className="flex items-center gap-2 text-sm text-red-400/80 hover:text-red-400 transition-colors">
                <Trash2 size={14} /> Delete this order
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function WebsiteOrders() {
  const { isViewAdmin, isAdmin, isWebsiteSupport } = useAuthStore()
  const readOnly = isViewAdmin || isWebsiteSupport
  const [orders, setOrders] = useState([])
  const [books, setBooks] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [editingOrder, setEditingOrder] = useState(null)

  const today = format(new Date(), 'yyyy-MM-dd')
  const [dateFrom, setDateFrom] = useState(today)
  const [dateTo, setDateTo] = useState(today)
  const [showAll, setShowAll] = useState(true)
  const [examFilter, setExamFilter] = useState('all')
  const [bookFilter, setBookFilter] = useState('all')
  const [productFilter, setProductFilter] = useState('all')
  const [languageFilter, setLanguageFilter] = useState('all')

  async function fetchOrders() {
    setLoading(true)
    const { data } = await supabase.from('website_orders')
      .select('*')
      .order('order_date', { ascending: false })
      .limit(1000)
    setOrders(data || [])
    setLoading(false)
  }

  async function fetchBooks() {
    const { data } = await supabase.from('books').select('title, medium, exam_level')
    setBooks(data || [])
  }

  useEffect(() => { fetchOrders(); fetchBooks() }, [])

  const bookMediumMap = useMemo(() => buildBookMediumMap(books), [books])
  const titleExamEntries = useMemo(() => buildTitleExamEntries(books), [books])
  const examOptions = useMemo(() => [...new Set(books.map(b => b.exam_level).filter(Boolean))].sort(), [books])
  const bookTitleOptions = useMemo(() => [...new Set(books.map(b => b.title).filter(Boolean))].sort(), [books])
  const productOptions = useMemo(() => [...new Set(orders.map(o => o.product_name).filter(Boolean))].sort(), [orders])

  function applyUpdate(orderId, patch) {
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, ...patch } : o))
    setSelectedOrder(prev => prev && prev.id === orderId ? { ...prev, ...patch } : prev)
  }

  async function handleShip(order, awb) {
    // AWB is optional at ship time — it often isn't known yet (courier
    // hasn't generated it, or it's a walk-in handoff) — and can always be
    // added or changed later via handleUpdateAwb, any time, shipped or not.
    const patch = { shipped: true, shipped_awb: awb.trim() || null, shipped_at: new Date().toISOString() }
    const { error } = await supabase.from('website_orders').update(patch).eq('id', order.id)
    if (error) { toast.error('Failed to save — has add_website_orders_fulfillment.sql been run in Supabase?'); return }
    applyUpdate(order.id, patch)
    toast.success('Marked as shipped')
  }

  async function handleUpdateAwb(order, awb) {
    const patch = { shipped_awb: awb.trim() || null }
    const { error } = await supabase.from('website_orders').update(patch).eq('id', order.id)
    if (error) { toast.error('Failed to save AWB'); return }
    applyUpdate(order.id, patch)
    toast.success(patch.shipped_awb ? 'AWB saved' : 'AWB cleared')
  }

  async function handleUnship(order) {
    const patch = { shipped: false, shipped_awb: null, shipped_at: null, delivered: false, delivered_at: null }
    const { error } = await supabase.from('website_orders').update(patch).eq('id', order.id)
    if (error) { toast.error('Failed to undo'); return }
    applyUpdate(order.id, patch)
    toast.success('Shipped status undone')
  }

  async function handleDeliver(order, delivered) {
    const patch = { delivered, delivered_at: delivered ? new Date().toISOString() : null }
    const { error } = await supabase.from('website_orders').update(patch).eq('id', order.id)
    if (error) { toast.error('Failed to update delivery status'); return }
    applyUpdate(order.id, patch)
    toast.success(delivered ? 'Marked as delivered' : 'Delivery unmarked')
  }

  async function handleEditSave(order, form) {
    const patch = {
      buyer_name: form.buyer_name.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      house: form.house.trim() || null,
      locality: form.locality.trim() || null,
      city: form.city.trim() || null,
      district: form.district.trim() || null,
      state: form.state.trim() || null,
      pincode: form.pincode.trim() || null,
      amount: form.amount === '' ? null : Number(form.amount),
      status: form.status.trim() || null,
      product_name: form.product_name.trim() || null,
      razorpay_order_id: form.razorpay_order_id.trim() || null,
      razorpay_payment_id: form.razorpay_payment_id.trim() || null,
    }
    const { error } = await supabase.rpc('update_website_order_details', {
      p_id: order.id,
      p_buyer_name: patch.buyer_name,
      p_phone: patch.phone,
      p_email: patch.email,
      p_house: patch.house,
      p_locality: patch.locality,
      p_city: patch.city,
      p_district: patch.district,
      p_state: patch.state,
      p_pincode: patch.pincode,
      p_amount: patch.amount,
      p_status: patch.status,
      p_product_name: patch.product_name,
      p_razorpay_order_id: patch.razorpay_order_id,
      p_razorpay_payment_id: patch.razorpay_payment_id,
    })
    if (error) { toast.error('Failed to save — has add_website_orders_detail_edit.sql been run in Supabase?'); return false }
    applyUpdate(order.id, patch)
    toast.success('Order details updated')
    return true
  }

  async function handleDelete(order) {
    const { error } = await supabase.from('website_orders').delete().eq('id', order.id)
    if (error) { toast.error('Failed to delete — has add_website_orders_delete.sql been run in Supabase?'); return }
    setOrders(prev => prev.filter(o => o.id !== order.id))
    setSelectedOrder(prev => prev && prev.id === order.id ? null : prev)
    setDeleteConfirm(null)
    toast.success('Order deleted')
  }

  const filtered = useMemo(() => {
    const list = orders.filter(o => {
      if (!showAll) {
        const d = safeLocalDate(o.order_date || o.created_at)
        if (dateFrom && (!d || d < dateFrom)) return false
        if (dateTo && (!d || d > dateTo)) return false
      }
      if (examFilter !== 'all' && !orderExamLevels(o, titleExamEntries, examOptions).has(examFilter)) return false
      if (bookFilter !== 'all' && !orderContainsBook(o, bookFilter)) return false
      if (productFilter !== 'all' && o.product_name !== productFilter) return false
      if (languageFilter !== 'all' && !orderLanguages(o, bookMediumMap).has(languageFilter)) return false
      const q = search.trim().toLowerCase()
      if (!q) return true
      return (
        o.buyer_name?.toLowerCase().includes(q) ||
        o.phone?.includes(search) ||
        o.email?.toLowerCase().includes(q) ||
        o.product_name?.toLowerCase().includes(q) ||
        o.cs_order_id?.toLowerCase().includes(q) ||
        o.city?.toLowerCase().includes(q) ||
        o.pincode?.includes(search)
      )
    })
    return [...list].sort((a, b) => {
      const stageDiff = fulfillmentStage(a) - fulfillmentStage(b)
      if (stageDiff !== 0) return stageDiff
      return new Date(b.order_date || 0) - new Date(a.order_date || 0)
    })
  }, [orders, search, dateFrom, dateTo, showAll, examFilter, bookFilter, productFilter, languageFilter, titleExamEntries, examOptions, bookMediumMap])

  const totalRevenue = filtered.reduce((s, o) => s + (parseFloat(o.amount) || 0), 0)
  const newCount = filtered.filter(o => !o.shipped).length

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-white text-2xl font-bold">Website Orders</h1>
          <p className="text-[#6b7280] text-sm mt-0.5">Live orders from championsquareias.com — synced automatically on payment</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setShowAll(a => !a)}
          className={`text-xs px-3 py-2 rounded-lg border font-medium transition-all ${showAll ? 'bg-[#bd0a0a] border-[#bd0a0a] text-white' : 'bg-[#2a2a45] border-[#2a2a45] text-[#9ca3af] hover:text-white'}`}>
          All
        </button>
        <input type="date" lang="en-GB" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
          className="bg-[#1a1a2e] border border-[#2a2a45] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#bd0a0a]" />
        <span className="text-[#6b7280] text-xs">to</span>
        <input type="date" lang="en-GB" value={dateTo} onChange={e => setDateTo(e.target.value)}
          className="bg-[#1a1a2e] border border-[#2a2a45] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#bd0a0a]" />
        <button onClick={() => { setDateFrom(today); setDateTo(today); setShowAll(false) }}
          className="text-xs px-3 py-2 rounded-lg bg-[#2a2a45] hover:bg-[#3a3a55] text-[#9ca3af] hover:text-white transition-all">
          Today
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
          <p className="text-[#6b7280] text-xs">Orders</p>
          <p className="text-white text-2xl font-bold mt-0.5">{filtered.length}</p>
        </div>
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
          <p className="text-[#6b7280] text-xs">New</p>
          <p className="text-orange-400 text-2xl font-bold mt-0.5">{newCount}</p>
        </div>
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
          <p className="text-[#6b7280] text-xs">Revenue</p>
          <p className="text-[#f0a500] text-2xl font-bold mt-0.5">₹{totalRevenue.toLocaleString('en-IN')}</p>
        </div>
      </div>

      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7280]" />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, phone, email, order ID, city or pincode..."
          className="w-full bg-[#1a1a2e] border border-[#2a2a45] rounded-lg pl-9 pr-4 py-2.5 text-white text-sm focus:outline-none focus:border-[#bd0a0a] placeholder-[#4b5563]" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {examOptions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 items-center">
            <span className="text-[#6b7280] text-xs">Exam</span>
            {['all', ...examOptions].map(e => (
              <button key={e} onClick={() => setExamFilter(e)}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${examFilter === e ? 'bg-[#bd0a0a] border-[#bd0a0a] text-white' : 'bg-[#1a1a2e] border-[#2a2a45] text-[#9ca3af] hover:text-white hover:border-[#bd0a0a]'}`}>
                {e === 'all' ? 'All' : e}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5 items-center">
          <span className="text-[#6b7280] text-xs">Language</span>
          {['all', 'Hindi', 'English', 'Both'].map(l => (
            <button key={l} onClick={() => setLanguageFilter(l)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${languageFilter === l ? 'bg-[#bd0a0a] border-[#bd0a0a] text-white' : 'bg-[#1a1a2e] border-[#2a2a45] text-[#9ca3af] hover:text-white hover:border-[#bd0a0a]'}`}>
              {l === 'all' ? 'All' : l}
            </button>
          ))}
        </div>
        <select value={bookFilter} onChange={e => setBookFilter(e.target.value)}
          className="bg-[#1a1a2e] border border-[#2a2a45] rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-[#bd0a0a] max-w-[220px]">
          <option value="all">All Books</option>
          {bookTitleOptions.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={productFilter} onChange={e => setProductFilter(e.target.value)}
          className="bg-[#1a1a2e] border border-[#2a2a45] rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-[#bd0a0a] max-w-[220px]">
          <option value="all">All Bundles / Products</option>
          {productOptions.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        {(examFilter !== 'all' || bookFilter !== 'all' || productFilter !== 'all' || languageFilter !== 'all') && (
          <button onClick={() => { setExamFilter('all'); setBookFilter('all'); setProductFilter('all'); setLanguageFilter('all') }}
            className="text-xs text-[#6b7280] hover:text-white underline">
            Clear filters
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {loading ? [...Array(3)].map((_, i) => (
          <div key={i} className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4 animate-pulse h-20" />
        )) : filtered.length === 0 ? (
          <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-10 text-center text-[#6b7280] text-sm">
            No website orders {orders.length === 0 ? 'yet — new paid orders on the website will appear here automatically' : 'match this filter'}
          </div>
        ) : filtered.map(o => (
          <div
            key={o.id}
            className="relative w-full bg-[#1a1a2e] border border-[#2a2a45] rounded-xl hover:border-[#3a3a55] transition-all"
          >
            <button
              type="button"
              onClick={() => setSelectedOrder(o)}
              className="w-full text-left p-4 active:opacity-70 transition-all touch-manipulation"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-white font-semibold text-sm truncate">{o.buyer_name || 'Unknown'}</p>
                    <span className="text-[#4b5563] text-xs flex-shrink-0">#{o.cs_order_id}</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    <p className="text-[#9ca3af] text-xs truncate">{o.product_name}</p>
                    {[...orderLanguages(o, bookMediumMap)].map(lang => <LanguageBadge key={lang} lang={lang} />)}
                  </div>
                  <div className="flex items-center gap-3 mt-1 flex-wrap">
                    {o.phone && <span className="text-[#6b7280] text-xs flex items-center gap-1"><Phone size={10} />{o.phone}</span>}
                    <span className="text-[#4b5563] text-xs">{safeFormat(o.order_date, 'dd MMM yy, hh:mm a')}</span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5 flex-shrink-0 pr-6">
                  <FulfillmentBadge order={o} />
                  {o.amount != null && <span className="text-[#f0a500] font-bold text-sm whitespace-nowrap">₹{Number(o.amount).toLocaleString('en-IN')}</span>}
                </div>
              </div>
            </button>
            {!readOnly && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setDeleteConfirm(o) }}
                title="Delete order"
                className="absolute top-4 right-4 text-[#4b5563] hover:text-red-400 p-1 transition-colors"
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        ))}
      </div>

      <OrderDetailModal
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onShip={handleShip}
        onUnship={handleUnship}
        onUpdateAwb={handleUpdateAwb}
        onDeliver={handleDeliver}
        onDeleteRequest={(order) => setDeleteConfirm(order)}
        onEditRequest={(order) => setEditingOrder(order)}
        bookMediumMap={bookMediumMap}
        readOnly={readOnly}
        canEdit={isAdmin}
      />

      <OrderEditModal
        order={editingOrder}
        onClose={() => setEditingOrder(null)}
        onSave={handleEditSave}
      />

      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60] p-4" onClick={() => setDeleteConfirm(null)}>
          <div
            className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-6 max-w-sm w-full space-y-4 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-red-500/15 flex items-center justify-center flex-shrink-0">
                <Trash2 size={18} className="text-red-400" />
              </div>
              <div>
                <h3 className="text-white font-bold text-base">Delete Order?</h3>
                <p className="text-[#6b7280] text-xs mt-0.5">This action cannot be undone</p>
              </div>
            </div>
            <p className="text-[#9ca3af] text-sm">
              Permanently delete order <span className="text-white font-semibold">#{deleteConfirm.cs_order_id}</span>{' '}
              from <span className="text-white font-semibold">{deleteConfirm.buyer_name || 'Unknown'}</span>?
              Use this to remove duplicate orders — it won't affect any other order's count or revenue.
            </p>
            <div className="flex gap-3 pt-1">
              <button onClick={() => setDeleteConfirm(null)}
                className="flex-1 px-4 py-2.5 rounded-lg bg-[#2a2a45] hover:bg-[#3a3a55] text-white text-sm font-medium transition-all">
                Cancel
              </button>
              <button onClick={() => handleDelete(deleteConfirm)}
                className="flex-1 px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-all flex items-center justify-center gap-2">
                <Trash2 size={14} /> Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
