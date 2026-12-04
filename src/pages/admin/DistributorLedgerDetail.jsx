import { Fragment, useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import { ArrowLeft, MapPin, Phone, Plus, X, Package, RotateCcw, Wallet, IndianRupee, FileDown, Loader2, Pencil, History, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { format } from 'date-fns'
import { logAction } from '../../lib/audit'
import { generateLedgerPdfBlob, downloadLedgerPdf, buildLedgerRows, ledgerBalanceLabel } from '../../lib/receipt'

const MODES = [
  { val: 'cash', label: 'Cash' },
  { val: 'upi', label: 'UPI' },
  { val: 'bank_transfer', label: 'Bank Transfer' },
  { val: 'cheque', label: 'Cheque' },
  { val: 'other', label: 'Other' },
]

function ReceivePaymentModal({ open, onClose, onSave, institution, initial }) {
  const today = new Date().toISOString().slice(0, 10)
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today)
  const [mode, setMode] = useState('cash')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    if (initial) {
      setAmount(String(initial.amount))
      setDate(initial.at.slice(0, 10))
      setMode(initial.mode)
      setNotes(initial.notes || '')
    } else {
      setAmount(''); setDate(today); setMode('cash'); setNotes('')
    }
  }, [open, initial])

  if (!open) return null

  async function handleSave() {
    const amt = parseFloat(amount)
    if (!amt || amt <= 0) { toast.error('Enter a valid amount'); return }
    if (!date) { toast.error('Pick a date'); return }
    setSaving(true)
    await onSave({ id: initial?.id, amount: amt, date, mode, notes: notes.trim() || null })
    setSaving(false)
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
      <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl w-full max-w-md p-6">
        <div className="flex items-start justify-between mb-5">
          <div>
            <h2 className="text-white font-semibold text-lg">{initial ? 'Edit Payment' : 'Receive Payment'}</h2>
            <p className="text-[#6b7280] text-sm mt-0.5">from {institution?.name}</p>
          </div>
          <button onClick={onClose} className="text-[#6b7280] hover:text-white p-1 rounded-lg hover:bg-[#2a2a45] transition-all">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4">
          <div>
            <label className="text-[#9ca3af] text-sm mb-1.5 block">Amount Received *</label>
            <div className="relative">
              <IndianRupee size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7280]" />
              <input type="number" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00"
                className="w-full bg-[#12121f] border border-[#2a2a45] rounded-lg pl-8 pr-3 py-2.5 text-white text-sm focus:outline-none focus:border-[#bd0a0a] placeholder-[#4b5563]" />
            </div>
          </div>
          <div>
            <label className="text-[#9ca3af] text-sm mb-1.5 block">Date *</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} max={today}
              className="w-full bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-[#bd0a0a]" />
          </div>
          <div>
            <label className="text-[#9ca3af] text-sm mb-1.5 block">Mode *</label>
            <div className="flex flex-wrap gap-2">
              {MODES.map(m => (
                <button key={m.val} onClick={() => setMode(m.val)}
                  className={`text-xs px-3 py-1.5 rounded-lg border font-medium transition-all ${mode === m.val ? 'bg-[#bd0a0a] border-[#bd0a0a] text-white' : 'bg-[#12121f] border-[#2a2a45] text-[#9ca3af] hover:text-white'}`}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-[#9ca3af] text-sm mb-1.5 block">Notes</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Optional"
              className="w-full bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-[#bd0a0a] resize-none placeholder-[#4b5563]" />
          </div>
        </div>
        <div className="flex gap-3 mt-6">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-lg border border-[#2a2a45] text-[#9ca3af] hover:bg-[#2a2a45] text-sm transition-all">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#bd0a0a] hover:bg-[#a00909] text-white font-semibold text-sm transition-all disabled:opacity-60">
            {saving ? 'Saving...' : initial ? 'Save Changes' : 'Save Entry'}
          </button>
        </div>
      </div>
    </div>
  )
}

function ManualEntryModal({ open, onClose, onSave, institution, initial }) {
  const today = new Date().toISOString().slice(0, 10)
  const [entryType, setEntryType] = useState('given')
  const [date, setDate] = useState(today)
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    if (initial) {
      setEntryType(initial.entryType)
      setDate(initial.at.slice(0, 10))
      setAmount(String(initial.amount))
      setNotes(initial.notes || '')
    } else {
      setEntryType('given'); setDate(today); setAmount(''); setNotes('')
    }
  }, [open, initial])

  if (!open) return null

  async function handleSave() {
    const amt = parseFloat(amount)
    if (!amt || amt <= 0) { toast.error('Enter a valid amount'); return }
    if (!date) { toast.error('Pick a date'); return }
    setSaving(true)
    await onSave({ id: initial?.id, entryType, date, amount: amt, notes: notes.trim() || null })
    setSaving(false)
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
      <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl w-full max-w-md p-6">
        <div className="flex items-start justify-between mb-5">
          <div>
            <h2 className="text-white font-semibold text-lg">{initial ? 'Edit Manual Entry' : 'Manual Entry'}</h2>
            <p className="text-[#6b7280] text-sm mt-0.5">Backfill pre-system history for {institution?.name}</p>
          </div>
          <button onClick={onClose} className="text-[#6b7280] hover:text-white p-1 rounded-lg hover:bg-[#2a2a45] transition-all">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4">
          <div>
            <label className="text-[#9ca3af] text-sm mb-1.5 block">Type *</label>
            <div className="flex gap-2">
              <button onClick={() => setEntryType('given')}
                className={`flex-1 text-sm px-3 py-2 rounded-lg border font-medium transition-all ${entryType === 'given' ? 'bg-[#bd0a0a] border-[#bd0a0a] text-white' : 'bg-[#12121f] border-[#2a2a45] text-[#9ca3af] hover:text-white'}`}>
                Given (Invoice)
              </button>
              <button onClick={() => setEntryType('received')}
                className={`flex-1 text-sm px-3 py-2 rounded-lg border font-medium transition-all ${entryType === 'received' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-[#12121f] border-[#2a2a45] text-[#9ca3af] hover:text-white'}`}>
                Received (Payment)
              </button>
            </div>
            <p className="text-[#4b5563] text-xs mt-1.5">
              {entryType === 'given' ? 'Posts as Purchase Invoice · Local Purchase — adds to balance' : 'Posts as Payment · Cash A/c — reduces balance'}
            </p>
          </div>
          <div>
            <label className="text-[#9ca3af] text-sm mb-1.5 block">Date *</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} max={today}
              className="w-full bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-[#bd0a0a]" />
          </div>
          <div>
            <label className="text-[#9ca3af] text-sm mb-1.5 block">Amount *</label>
            <div className="relative">
              <IndianRupee size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7280]" />
              <input type="number" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00"
                className="w-full bg-[#12121f] border border-[#2a2a45] rounded-lg pl-8 pr-3 py-2.5 text-white text-sm focus:outline-none focus:border-[#bd0a0a] placeholder-[#4b5563]" />
            </div>
          </div>
          <div>
            <label className="text-[#9ca3af] text-sm mb-1.5 block">Notes</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Optional"
              className="w-full bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-[#bd0a0a] resize-none placeholder-[#4b5563]" />
          </div>
        </div>
        <div className="flex gap-3 mt-6">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-lg border border-[#2a2a45] text-[#9ca3af] hover:bg-[#2a2a45] text-sm transition-all">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#bd0a0a] hover:bg-[#a00909] text-white font-semibold text-sm transition-all disabled:opacity-60">
            {saving ? 'Saving...' : initial ? 'Save Changes' : 'Add Entry'}
          </button>
        </div>
      </div>
    </div>
  )
}

function PdfRangeModal({ open, onClose, onConfirm, generating }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  useEffect(() => {
    if (open) { setFrom(''); setTo('') }
  }, [open])

  if (!open) return null

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
      <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl w-full max-w-sm p-6">
        <div className="flex items-start justify-between mb-5">
          <div>
            <h2 className="text-white font-semibold text-lg">Download Ledger PDF</h2>
            <p className="text-[#6b7280] text-sm mt-0.5">Pick a time frame, or leave blank for all time</p>
          </div>
          <button onClick={onClose} className="text-[#6b7280] hover:text-white p-1 rounded-lg hover:bg-[#2a2a45] transition-all">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[#9ca3af] text-sm mb-1.5 block">From</label>
              <input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)}
                className="w-full bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-[#bd0a0a]" />
            </div>
            <div>
              <label className="text-[#9ca3af] text-sm mb-1.5 block">To</label>
              <input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)}
                className="w-full bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-[#bd0a0a]" />
            </div>
          </div>
          {(from || to) && (
            <button onClick={() => { setFrom(''); setTo('') }} className="text-xs text-[#9ca3af] hover:text-white underline">
              Clear — use all time
            </button>
          )}
        </div>
        <div className="flex gap-3 mt-6">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-lg border border-[#2a2a45] text-[#9ca3af] hover:bg-[#2a2a45] text-sm transition-all">Cancel</button>
          <button onClick={() => onConfirm({ from: from || null, to: to || null })} disabled={generating}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#bd0a0a] hover:bg-[#a00909] text-white font-semibold text-sm transition-all disabled:opacity-60">
            {generating ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
            {generating ? 'Preparing...' : 'Download'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function DistributorLedgerDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { profile, ledgerAccess, isAdmin } = useAuthStore()
  const basePath = location.pathname.startsWith('/admin') ? '/admin'
    : location.pathname.startsWith('/accountant') ? '/accountant'
    : '/issuer'

  const [institution, setInstitution] = useState(null)
  const [allotments, setAllotments] = useState([])
  const [payments, setPayments] = useState([])
  const [manualEntries, setManualEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [paymentModal, setPaymentModal] = useState(null) // null closed, {} new, {...tx} editing
  const [manualModal, setManualModal] = useState(null) // null closed, {} new, {...tx} editing
  const [pdfModalOpen, setPdfModalOpen] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)

  useEffect(() => { fetchAll() }, [id])

  async function fetchAll() {
    setLoading(true)
    const [{ data: inst }, { data: alts }, { data: pays }, { data: manual }] = await Promise.all([
      supabase.from('institutions').select('*').eq('id', id).single(),
      supabase.from('allotments').select('qty, unit_mrp, discount_pct, allotted_at, is_reversal, books(mrp)').eq('institution_id', id).order('allotted_at', { ascending: false }),
      supabase.from('distributor_payments').select('*, users(name)').eq('institution_id', id).order('paid_at', { ascending: false }),
      supabase.from('distributor_manual_entries').select('*').eq('institution_id', id).order('entry_date', { ascending: false }).order('created_at', { ascending: false }),
    ])
    if (!inst) { toast.error('Distributor not found'); navigate(`${basePath}/distributors-ledger`); return }
    setInstitution(inst)
    setAllotments(alts || [])
    setPayments(pays || [])
    setManualEntries(manual || [])
    setLoading(false)
  }

  const totals = useMemo(() => {
    const totalGiven = allotments.filter(a => (a.qty || 0) > 0).reduce((s, a) => s + a.qty, 0)
    const totalReturned = allotments.filter(a => (a.qty || 0) < 0).reduce((s, a) => s + Math.abs(a.qty), 0)
    const autoOwed = allotments.reduce((s, a) => {
      const mrp = a.unit_mrp ?? a.books?.mrp ?? 0
      const disc = a.discount_pct || 0
      return s + +(mrp * (1 - disc / 100)).toFixed(2) * (a.qty || 0)
    }, 0)
    const manualGiven = manualEntries.filter(m => m.entry_type === 'given').reduce((s, m) => s + Number(m.amount || 0), 0)
    const manualReceived = manualEntries.filter(m => m.entry_type === 'received').reduce((s, m) => s + Number(m.amount || 0), 0)
    const totalOwed = autoOwed + manualGiven
    const totalReceived = payments.reduce((s, p) => s + Number(p.amount || 0), 0) + manualReceived
    const outstanding = totalOwed - totalReceived
    return { totalGiven, totalReturned, totalOwed, totalReceived, outstanding }
  }, [allotments, payments, manualEntries])

  const transactions = useMemo(() => {
    const batchMap = {}
    for (const a of allotments) {
      // grouped the same way InstitutionDetail batches allotments — by the
      // first 19 chars of allotted_at — so a batch always nets to exactly
      // one ledger line here, matching what the Distributor Detail page
      // shows as a single dispatch/take-back action
      const key = a.allotted_at.substring(0, 19)
      if (!batchMap[key]) batchMap[key] = { at: a.allotted_at, qty: 0, value: 0, is_reversal: a.is_reversal }
      batchMap[key].qty += a.qty || 0
      const mrp = a.unit_mrp ?? a.books?.mrp ?? 0
      const disc = a.discount_pct || 0
      batchMap[key].value += +(mrp * (1 - disc / 100)).toFixed(2) * (a.qty || 0)
    }
    const batchTx = Object.values(batchMap).map(b => ({
      type: b.is_reversal ? 'return' : 'issue',
      at: b.at,
      qty: Math.abs(b.qty),
      value: b.value,
    }))
    const paymentTx = payments.map(p => ({
      type: 'payment',
      id: p.id,
      at: p.paid_at,
      amount: Number(p.amount),
      mode: p.mode,
      notes: p.notes,
      by: p.users?.name,
    }))
    // pre-system backfill — no book/qty detail, just a flat amount that
    // behaves like a Purchase Invoice (given) or Payment (received)
    const manualTx = manualEntries.map(m => ({
      type: m.entry_type === 'given' ? 'manual-given' : 'manual-received',
      id: m.id,
      entryType: m.entry_type,
      at: m.entry_date,
      created_at: m.created_at,
      amount: Number(m.amount),
      value: m.entry_type === 'given' ? Number(m.amount) : -Number(m.amount),
      notes: m.notes,
      isManual: true,
    }))
    return [...batchTx, ...paymentTx, ...manualTx]
  }, [allotments, payments, manualEntries])

  // same ordering, voucher labels, and running balance as the PDF — built
  // from the shared helper so the two views can never show different numbers
  const ledger = useMemo(() => buildLedgerRows(transactions, 0, false), [transactions])

  async function handleDownloadPdf({ from, to }) {
    if (downloadingPdf) return
    setDownloadingPdf(true)
    try {
      // walk the full history chronologically so a "From" date still opens
      // on the correct carried-forward balance, instead of resetting to 0
      // and making the period's closing balance look wrong
      const sortedAsc = transactions.slice().sort((a, b) => new Date(a.at) - new Date(b.at))
      const fromDate = from ? new Date(`${from}T00:00:00`) : null
      const toDate = to ? new Date(`${to}T23:59:59`) : null
      let openingBalance = 0
      const periodTx = []
      for (const t of sortedAsc) {
        const at = new Date(t.at)
        if (fromDate && at < fromDate) {
          openingBalance += t.type === 'payment' ? -t.amount : t.value
          continue
        }
        if (toDate && at > toDate) continue
        periodTx.push(t)
      }
      const periodLabel = !from && !to ? 'All Time'
        : `${from ? format(new Date(`${from}T00:00:00`), 'dd MMM yyyy') : 'Start'} - ${to ? format(new Date(`${to}T00:00:00`), 'dd MMM yyyy') : 'Today'}`

      const blob = await generateLedgerPdfBlob({
        distributor_name: institution.name,
        transactions: periodTx,
        opening_balance: openingBalance,
        period_label: periodLabel,
        generated_at: new Date().toISOString(),
      })
      downloadLedgerPdf(blob, institution.name)
      setPdfModalOpen(false)
    } catch {
      toast.error('Failed to generate ledger PDF')
    } finally {
      setDownloadingPdf(false)
    }
  }

  async function handleSavePayment({ id: paymentId, amount, date, mode, notes }) {
    if (paymentId) {
      const { error } = await supabase.from('distributor_payments')
        .update({ amount, paid_at: date, mode, notes })
        .eq('id', paymentId)
      if (error) { toast.error('Failed to update payment'); return }
      toast.success('Payment updated')
      logAction('DISTRIBUTOR_PAYMENT_EDITED', `${institution.name} — ₹${amount} via ${mode}`)
    } else {
      const { error } = await supabase.from('distributor_payments').insert({
        institution_id: id,
        amount,
        paid_at: date,
        mode,
        notes,
        received_by: profile?.id,
      })
      if (error) { toast.error('Failed to record payment'); return }
      toast.success('Payment recorded')
      logAction('DISTRIBUTOR_PAYMENT_RECEIVED', `${institution.name} — ₹${amount} via ${mode}`)
    }
    setPaymentModal(null)
    fetchAll()
  }

  async function handleSaveManualEntry({ id: entryId, entryType, date, amount, notes }) {
    if (entryId) {
      const { error } = await supabase.from('distributor_manual_entries')
        .update({ entry_type: entryType, entry_date: date, amount, notes })
        .eq('id', entryId)
      if (error) { toast.error('Failed to update manual entry — has the latest add_distributor_manual_entries SQL been run in Supabase?'); return }
      toast.success('Manual entry updated')
      logAction('DISTRIBUTOR_MANUAL_ENTRY_EDITED', `${institution.name} — ${entryType} ₹${amount} (manual)`)
    } else {
      const { error } = await supabase.from('distributor_manual_entries').insert({
        institution_id: id,
        entry_type: entryType,
        entry_date: date,
        amount,
        notes,
        created_by: profile?.id,
      })
      if (error) { toast.error('Failed to add manual entry — has add_distributor_manual_entries.sql been run in Supabase?'); return }
      toast.success('Manual entry added')
      logAction('DISTRIBUTOR_MANUAL_ENTRY_ADDED', `${institution.name} — ${entryType} ₹${amount} (manual)`)
    }
    setManualModal(null)
    fetchAll()
  }

  async function handleDeleteManualEntry(entry) {
    if (!window.confirm(`Delete this manual ${entry.entryType === 'given' ? 'given' : 'received'} entry of ₹${Math.round(entry.amount).toLocaleString('en-IN')}? This cannot be undone.`)) return
    const { error } = await supabase.from('distributor_manual_entries').delete().eq('id', entry.id)
    if (error) { toast.error('Failed to delete manual entry'); return }
    toast.success('Manual entry deleted')
    logAction('DISTRIBUTOR_MANUAL_ENTRY_DELETED', `${institution.name} — ${entry.entryType} ₹${entry.amount} (manual)`)
    fetchAll()
  }

  if (loading || !institution) {
    return (
      <div className="p-4 md:p-6 space-y-4">
        <div className="h-8 w-48 bg-[#1a1a2e] rounded animate-pulse" />
        <div className="h-32 bg-[#1a1a2e] rounded-xl animate-pulse" />
      </div>
    )
  }

  const modeLabel = v => MODES.find(m => m.val === v)?.label || v

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(`${basePath}/distributors-ledger`)}
          className="text-[#9ca3af] hover:text-white p-1.5 rounded-lg hover:bg-[#2a2a45] transition-all flex-shrink-0">
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-white text-xl font-bold truncate">{institution.name}</h1>
          <div className="flex items-center gap-3 text-[#6b7280] text-xs mt-0.5">
            {institution.location && <span className="flex items-center gap-1"><MapPin size={10} /> {institution.location}</span>}
            {institution.phone && <span className="flex items-center gap-1"><Phone size={10} /> {institution.phone}</span>}
          </div>
        </div>
        <button onClick={() => setPdfModalOpen(true)}
          className="flex items-center gap-2 bg-[#2a2a45] hover:bg-[#3a3a55] text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-all flex-shrink-0">
          <FileDown size={16} /> Download PDF
        </button>
        {ledgerAccess === 'edit' && (
          <button onClick={() => setManualModal({})}
            className="flex items-center gap-2 bg-[#2a2a45] hover:bg-[#3a3a55] text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-all flex-shrink-0">
            <History size={16} /> Manual Entry
          </button>
        )}
        {ledgerAccess === 'edit' && (
          <button onClick={() => setPaymentModal({})}
            className="flex items-center gap-2 bg-[#bd0a0a] hover:bg-[#a00909] text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-all flex-shrink-0">
            <Plus size={16} /> Receive Payment
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4" title="Counts only system (auto-tracked) dispatches — manual entries are a flat amount with no book quantity attached">
          <p className="text-[#6b7280] text-[10px] uppercase tracking-wide flex items-center gap-1 flex-wrap">
            Books Given
            <span className="text-[8px] px-1 py-0.5 rounded bg-[#2a2a45] text-[#6b7280] normal-case tracking-normal">system only</span>
          </p>
          <p className="text-white text-xl font-bold mt-1">{totals.totalGiven}</p>
        </div>
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4" title="Counts only system (auto-tracked) returns — manual entries are a flat amount with no book quantity attached">
          <p className="text-[#6b7280] text-[10px] uppercase tracking-wide flex items-center gap-1 flex-wrap">
            Books Returned
            <span className="text-[8px] px-1 py-0.5 rounded bg-[#2a2a45] text-[#6b7280] normal-case tracking-normal">system only</span>
          </p>
          <p className="text-red-400 text-xl font-bold mt-1">{totals.totalReturned}</p>
        </div>
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
          <p className="text-[#6b7280] text-[10px] uppercase tracking-wide">Money On Him</p>
          <p className="text-[#f0a500] text-xl font-bold mt-1">₹{Math.round(totals.totalOwed).toLocaleString('en-IN')}</p>
        </div>
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
          <p className="text-[#6b7280] text-[10px] uppercase tracking-wide">Received</p>
          <p className="text-emerald-400 text-xl font-bold mt-1">₹{Math.round(totals.totalReceived).toLocaleString('en-IN')}</p>
        </div>
        <div className="bg-[#1a1a2e] border border-[#bd0a0a]/30 rounded-xl p-4">
          <p className="text-[#6b7280] text-[10px] uppercase tracking-wide">Outstanding</p>
          <p className={`text-xl font-bold mt-1 ${totals.outstanding > 0 ? 'text-[#bd0a0a]' : 'text-emerald-400'}`}>
            ₹{Math.round(Math.abs(totals.outstanding)).toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#2a2a45] flex items-center justify-between">
          <h2 className="text-white font-semibold text-sm">Transaction History</h2>
          <p className="text-[#6b7280] text-[11px]">Same columns &amp; running balance as the Ledger PDF</p>
        </div>
        {ledger.rows.length === 0 ? (
          <p className="text-[#6b7280] text-sm text-center py-10">No transactions yet</p>
        ) : (
          <>
            {/* Desktop table — mirrors the Ledger PDF's (A)-(F) columns so the two always agree */}
            <div className="mob-table overflow-x-auto">
              <table className="w-full min-w-[840px]">
                <thead>
                  <tr className="border-b border-[#2a2a45]">
                    {['DATE', 'VOUCHER TYPE', 'PARTICULARS', 'TO PAY (DR)', 'TO RECEIVE (CR)', 'BALANCE', ''].map(h => (
                      <th key={h} className="text-left text-[#6b7280] text-xs font-medium px-5 py-3">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2a2a45]">
                  {ledger.rows.map((r, i) => {
                    const t = r.source
                    const bal = ledgerBalanceLabel(r.balance)
                    const isPaymentLike = r.type === 'payment' || r.type === 'manual-received'
                    return (
                      <Fragment key={t?.id || `row-${i}`}>
                        {ledger.dividerAfter === i && (
                          <tr>
                            <td colSpan={7} className="px-5 py-2 text-center text-[11px] font-semibold text-indigo-300 bg-indigo-500/10">
                              System Entries Begin Below — rows above are manually entered pre-system records
                            </td>
                          </tr>
                        )}
                        <tr className={`hover:bg-[#12121f] transition-colors ${r.isManual ? 'bg-indigo-500/[0.03]' : ''}`}>
                          <td className="px-5 py-3 text-[#9ca3af] text-sm whitespace-nowrap">{r.at ? format(new Date(r.at), 'dd MMM yyyy') : '-'}</td>
                          <td className="px-5 py-3 text-white text-sm font-medium whitespace-nowrap">
                            {r.voucherType}
                            {r.isManual && (
                              <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 font-bold tracking-wide align-middle">MANUAL</span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-[#9ca3af] text-sm">
                            {r.particulars}
                            {t?.type === 'payment' && <span className="block text-[#6b7280] text-xs mt-0.5">{modeLabel(t.mode)}{t.by ? ` · by ${t.by}` : ''}</span>}
                            {!isPaymentLike && !r.isManual && t && <span className="block text-[#6b7280] text-xs mt-0.5">{t.qty} cop{t.qty === 1 ? 'y' : 'ies'}</span>}
                            {t?.notes && <span className="block text-[#4b5563] text-xs mt-0.5">{t.notes}</span>}
                          </td>
                          <td className={`px-5 py-3 text-right text-sm font-semibold whitespace-nowrap ${
                            r.type === 'payment' ? 'text-emerald-400' : r.type === 'manual-received' ? 'text-indigo-300' : r.type === 'return' ? 'text-red-400' : 'text-[#6b7280]'
                          }`}>
                            {r.toPay != null ? `₹${Math.round(r.toPay).toLocaleString('en-IN')}` : '-'}
                          </td>
                          <td className={`px-5 py-3 text-right text-sm font-semibold whitespace-nowrap ${
                            r.type === 'issue' ? 'text-[#f0a500]' : r.type === 'manual-given' ? 'text-indigo-300' : 'text-[#6b7280]'
                          }`}>
                            {r.toReceive != null ? `₹${Math.round(r.toReceive).toLocaleString('en-IN')}` : '-'}
                          </td>
                          <td className={`px-5 py-3 text-right text-sm font-bold whitespace-nowrap ${bal.side === 'Cr' ? 'text-emerald-400' : 'text-[#f0a500]'}`}>
                            ₹{bal.amount} <span className="text-[10px] font-normal text-[#6b7280]">{bal.side}</span>
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex items-center justify-end gap-1">
                              {t?.type === 'payment' && isAdmin && (
                                <button onClick={() => setPaymentModal(t)}
                                  className="text-[#4b5563] hover:text-white p-1.5 rounded-lg hover:bg-[#2a2a45] transition-all" title="Edit payment">
                                  <Pencil size={13} />
                                </button>
                              )}
                              {r.isManual && ledgerAccess === 'edit' && (
                                <>
                                  <button onClick={() => setManualModal(t)}
                                    className="text-[#4b5563] hover:text-white p-1.5 rounded-lg hover:bg-[#2a2a45] transition-all" title="Edit manual entry">
                                    <Pencil size={13} />
                                  </button>
                                  <button onClick={() => handleDeleteManualEntry(t)}
                                    className="text-[#4b5563] hover:text-red-400 p-1.5 rounded-lg hover:bg-[#2a2a45] transition-all" title="Delete manual entry">
                                    <Trash2 size={13} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="mob-cards divide-y divide-[#2a2a45]">
              {ledger.rows.map((r, i) => {
                const t = r.source
                const bal = ledgerBalanceLabel(r.balance)
                const isPaymentLike = r.type === 'payment' || r.type === 'manual-received'
                const isReturn = r.type === 'return'
                const label = isPaymentLike ? 'Payment Received' : isReturn ? 'Books Returned' : 'Books Given'
                const amountVal = r.toPay != null ? r.toPay : r.toReceive
                return (
                  <Fragment key={t?.id || `card-${i}`}>
                    {ledger.dividerAfter === i && (
                      <div className="px-5 py-2 text-center text-[11px] font-semibold text-indigo-300 bg-indigo-500/10">
                        System Entries Begin Below — rows above are manually entered pre-system records
                      </div>
                    )}
                    <div className={`flex items-center gap-3 px-5 py-3.5 ${r.isManual ? 'bg-indigo-500/[0.03]' : ''}`}>
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                        isPaymentLike ? 'bg-emerald-500/10' : isReturn ? 'bg-red-500/10' : 'bg-[#bd0a0a]/10'
                      }`}>
                        {isPaymentLike ? <Wallet size={16} className="text-emerald-400" />
                          : isReturn ? <RotateCcw size={16} className="text-red-400" />
                          : <Package size={16} className="text-[#bd0a0a]" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-white text-sm font-medium flex items-center gap-1.5 flex-wrap">
                          {label}
                          {r.isManual && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 font-bold tracking-wide">MANUAL</span>
                          )}
                        </p>
                        <p className="text-[#6b7280] text-xs mt-0.5">
                          {r.at ? format(new Date(r.at), 'dd MMM yyyy, hh:mm a') : '-'}
                          {t?.type === 'payment' && ` · ${modeLabel(t.mode)}${t.by ? ` · by ${t.by}` : ''}`}
                          {!isPaymentLike && !r.isManual && t && ` · ${t.qty} cop${t.qty === 1 ? 'y' : 'ies'}`}
                        </p>
                        {t?.notes && <p className="text-[#4b5563] text-xs mt-0.5">{t.notes}</p>}
                        <p className="text-[#6b7280] text-[11px] mt-1">
                          Balance: <span className={`font-semibold ${bal.side === 'Cr' ? 'text-emerald-400' : 'text-[#f0a500]'}`}>₹{bal.amount} {bal.side}</span>
                        </p>
                      </div>
                      <p className={`text-sm font-bold flex-shrink-0 ${
                        isPaymentLike ? 'text-emerald-400' : isReturn ? 'text-red-400' : 'text-[#f0a500]'
                      }`}>
                        {isPaymentLike ? '+' : isReturn ? '−' : ''}₹{Math.round(Math.abs(amountVal)).toLocaleString('en-IN')}
                      </p>
                      {t?.type === 'payment' && isAdmin && (
                        <button onClick={() => setPaymentModal(t)}
                          className="text-[#4b5563] hover:text-white p-1.5 rounded-lg hover:bg-[#2a2a45] transition-all flex-shrink-0" title="Edit payment">
                          <Pencil size={13} />
                        </button>
                      )}
                      {r.isManual && ledgerAccess === 'edit' && (
                        <>
                          <button onClick={() => setManualModal(t)}
                            className="text-[#4b5563] hover:text-white p-1.5 rounded-lg hover:bg-[#2a2a45] transition-all flex-shrink-0" title="Edit manual entry">
                            <Pencil size={13} />
                          </button>
                          <button onClick={() => handleDeleteManualEntry(t)}
                            className="text-[#4b5563] hover:text-red-400 p-1.5 rounded-lg hover:bg-[#2a2a45] transition-all flex-shrink-0" title="Delete manual entry">
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </Fragment>
                )
              })}
            </div>
          </>
        )}
      </div>

      <ReceivePaymentModal
        open={!!paymentModal}
        onClose={() => setPaymentModal(null)}
        onSave={handleSavePayment}
        institution={institution}
        initial={paymentModal?.id ? paymentModal : null}
      />
      <ManualEntryModal
        open={!!manualModal}
        onClose={() => setManualModal(null)}
        onSave={handleSaveManualEntry}
        institution={institution}
        initial={manualModal?.id ? manualModal : null}
      />
      <PdfRangeModal open={pdfModalOpen} onClose={() => setPdfModalOpen(false)} onConfirm={handleDownloadPdf} generating={downloadingPdf} />
    </div>
  )
}
