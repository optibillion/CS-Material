import { useEffect, useState, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { Search, MapPin, Phone, X, AlertTriangle, User, PhoneCall, CheckSquare, Square, CreditCard } from 'lucide-react'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import { useAuthStore } from '../../store/authStore'

function safeFormat(dateStr, fmt) {
  if (!dateStr) return '—'
  const d = new Date(dateStr)
  return isNaN(d.getTime()) ? '—' : format(d, fmt)
}

const STATUS_META = {
  Purchased: { label: 'Purchased', cls: 'bg-blue-500/20 text-blue-400 border-blue-500/30' },
  Contacted: { label: 'Contacted', cls: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' },
  New: { label: 'New', cls: 'bg-orange-500/20 text-orange-400 border-orange-500/30' },
}

function statusRank(status) { return status === 'New' || !status ? 0 : 1 }

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.New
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

function LeadDetailModal({ lead, onClose, onSetStatus, onSaveRemark, readOnly }) {
  const [remark, setRemark] = useState('')
  const [savingRemark, setSavingRemark] = useState(false)

  useEffect(() => { setRemark(lead?.remark || '') }, [lead?.id])

  if (!lead) return null
  const address = [lead.house, lead.locality, lead.city, lead.district, lead.state, lead.pincode].filter(Boolean).join(', ')

  async function handleSaveRemark() {
    setSavingRemark(true)
    await onSaveRemark(lead, remark)
    setSavingRemark(false)
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4" onClick={onClose}>
      <div
        className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl w-full max-w-lg max-h-[85vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between px-6 py-5 border-b border-[#2a2a45] flex-shrink-0">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-white font-bold text-lg">#{lead.attempt_id}</h2>
              <StatusBadge status={lead.status} />
            </div>
            <p className="text-[#6b7280] text-xs mt-1">{safeFormat(lead.attempt_date, 'dd MMM yyyy, hh:mm a')}</p>
          </div>
          <div className="flex items-start gap-3">
            {lead.amount != null && <span className="text-[#f0a500] font-bold text-xl">₹{Number(lead.amount).toLocaleString('en-IN')}</span>}
            <button onClick={onClose} className="text-[#6b7280] hover:text-white p-1 -mt-1"><X size={18} /></button>
          </div>
        </div>

        <div className="px-6 py-5 overflow-y-auto space-y-0">
          <Section icon={PhoneCall} label="Follow-up">
            {readOnly ? (
              <div className="space-y-2">
                {['Contacted', 'Purchased'].map(s => {
                  const active = lead.status === s
                  return (
                    <div key={s} className="flex items-center gap-2 text-sm">
                      {active ? <CheckSquare size={16} className="text-emerald-400 flex-shrink-0" /> : <Square size={16} className="text-[#9ca3af] flex-shrink-0" />}
                      <span className={active ? 'text-white font-medium' : 'text-[#9ca3af]'}>{s}</span>
                      {active && lead.contacted_at && (
                        <span className="text-[#4b5563] text-xs">
                          · {safeFormat(lead.contacted_at, 'dd MMM yyyy, hh:mm a')}{lead.status_updated_by_user?.name ? ` · by ${lead.status_updated_by_user.name}` : ''}
                        </span>
                      )}
                    </div>
                  )
                })}
                {lead.remark && (
                  <div className="bg-[#12121f] border border-[#2a2a45] rounded-lg p-2 mt-2">
                    <p className="text-[#9ca3af] text-xs">{lead.remark}</p>
                    {lead.remark_updated_by_user?.name && (
                      <p className="text-[#4b5563] text-[10px] mt-1 text-right">— {lead.remark_updated_by_user.name}</p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-4">
                  {['Contacted', 'Purchased'].map(s => {
                    const active = lead.status === s
                    return (
                      <button key={s} onClick={() => onSetStatus(lead, active ? 'New' : s)}
                        className="flex items-center gap-2 text-sm transition-colors">
                        {active ? <CheckSquare size={16} className="text-emerald-400 flex-shrink-0" /> : <Square size={16} className="text-[#9ca3af] flex-shrink-0" />}
                        <span className={active ? 'text-white font-medium' : 'text-[#9ca3af]'}>{s}</span>
                      </button>
                    )
                  })}
                  {lead.status !== 'New' && lead.contacted_at && (
                    <span className="text-[#4b5563] text-xs">
                      · {safeFormat(lead.contacted_at, 'dd MMM yyyy, hh:mm a')}{lead.status_updated_by_user?.name ? ` · by ${lead.status_updated_by_user.name}` : ''}
                    </span>
                  )}
                </div>
                <div>
                  <textarea value={remark} onChange={e => setRemark(e.target.value)} placeholder="Remark (optional)" rows={2}
                    className="w-full bg-[#12121f] border border-[#2a2a45] rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-[#bd0a0a] placeholder-[#4b5563] resize-none" />
                  {remark === (lead.remark || '') && lead.remark && lead.remark_updated_by_user?.name && (
                    <p className="text-[#4b5563] text-[10px] mt-1 text-right">— {lead.remark_updated_by_user.name}</p>
                  )}
                  {remark !== (lead.remark || '') && (
                    <button onClick={handleSaveRemark} disabled={savingRemark}
                      className="mt-1.5 text-xs px-3 py-1.5 rounded-lg bg-[#2a2a45] hover:bg-[#3a3a55] text-white font-medium transition-all disabled:opacity-50">
                      {savingRemark ? 'Saving...' : 'Save Remark'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </Section>

          <Section icon={AlertTriangle} label="Why It Failed">
            <div className="bg-[#12121f] border border-[#2a2a45] rounded-lg p-3">
              <p className="text-white text-sm font-medium">{lead.error_reason || 'Unknown reason'}</p>
              {lead.error_description && <p className="text-[#9ca3af] text-xs mt-1">{lead.error_description}</p>}
            </div>
          </Section>

          <Section icon={CreditCard} label="Product">
            <p className="text-white text-sm font-medium leading-snug">{lead.product_name}</p>
          </Section>

          <Section icon={User} label="Customer">
            <div className="divide-y divide-[#2a2a45]/60">
              <Field label="Naam / Name" value={lead.buyer_name} />
              <Field label="Mobile" value={lead.phone} />
              <Field label="Email" value={lead.email} />
            </div>
          </Section>

          {address && (
            <Section icon={MapPin} label="Address">
              <p className="text-[#e5e7eb] text-xs leading-relaxed">{address}</p>
            </Section>
          )}

          <Section icon={CreditCard} label="Payment">
            <div className="divide-y divide-[#2a2a45]/60">
              <Field label="Amount Attempted" value={lead.amount != null ? `₹${Number(lead.amount).toLocaleString('en-IN')}` : null} />
              <Field label="Razorpay Order ID" value={lead.razorpay_order_id} />
              <Field label="Payment ID" value={lead.razorpay_payment_id} />
            </div>
          </Section>
        </div>
      </div>
    </div>
  )
}

export default function WebsiteFailedOrders() {
  const { isViewAdmin, profile } = useAuthStore()
  const [leads, setLeads] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedLead, setSelectedLead] = useState(null)
  const [statusFilter, setStatusFilter] = useState('all') // 'all' | 'New' | 'Contacted'

  async function fetchLeads() {
    setLoading(true)
    let { data, error } = await supabase.from('website_failed_orders')
      .select('*, status_updated_by_user:users!website_failed_orders_status_updated_by_fkey(name), remark_updated_by_user:users!website_failed_orders_remark_updated_by_fkey(name)')
      .order('attempt_date', { ascending: false })
      .limit(1000)
    if (error) {
      // falls back to the plain query if add_website_failed_orders_attribution.sql
      // hasn't been run yet — the named FK hints above 400 the whole request
      // otherwise, which would silently hide every lead instead of just the names
      console.warn('Attribution join failed, falling back to plain query:', error.message)
      ;({ data } = await supabase.from('website_failed_orders')
        .select('*')
        .order('attempt_date', { ascending: false })
        .limit(1000))
    }
    setLeads(data || [])
    setLoading(false)
  }

  useEffect(() => { fetchLeads() }, [])

  function applyUpdate(id, patch) {
    setLeads(prev => prev.map(l => l.id === id ? { ...l, ...patch } : l))
    setSelectedLead(prev => prev && prev.id === id ? { ...prev, ...patch } : prev)
  }

  async function handleSetStatus(lead, status) {
    const marking = status !== 'New'
    const patch = {
      status,
      contacted_at: marking ? new Date().toISOString() : null,
      status_updated_by: marking ? (profile?.id || null) : null,
    }
    const { error } = await supabase.from('website_failed_orders').update(patch).eq('id', lead.id)
    if (error) { toast.error('Failed to save — has add_website_failed_orders.sql been run in Supabase?'); return }
    applyUpdate(lead.id, { ...patch, status_updated_by_user: marking ? { name: profile?.name } : null })
    toast.success(status === 'New' ? `${lead.status} unmarked` : `Marked as ${status.toLowerCase()}`)
  }

  async function handleSaveRemark(lead, remark) {
    const trimmed = remark.trim()
    const patch = { remark: trimmed || null, remark_updated_by: trimmed ? (profile?.id || null) : null }
    const { error } = await supabase.from('website_failed_orders').update(patch).eq('id', lead.id)
    if (error) { toast.error('Failed to save remark — has add_website_failed_orders_remark.sql been run in Supabase?'); return }
    applyUpdate(lead.id, { ...patch, remark_updated_by_user: trimmed ? { name: profile?.name } : null })
    toast.success('Remark saved')
  }

  const filtered = useMemo(() => {
    const list = leads.filter(l => {
      if (statusFilter !== 'all' && l.status !== statusFilter) return false
      const q = search.trim().toLowerCase()
      if (!q) return true
      return (
        l.buyer_name?.toLowerCase().includes(q) ||
        l.phone?.includes(search) ||
        l.email?.toLowerCase().includes(q) ||
        l.product_name?.toLowerCase().includes(q) ||
        l.attempt_id?.toLowerCase().includes(q) ||
        l.error_reason?.toLowerCase().includes(q)
      )
    })
    return [...list].sort((a, b) => {
      const rankDiff = statusRank(a.status) - statusRank(b.status)
      if (rankDiff !== 0) return rankDiff
      return new Date(b.attempt_date || 0) - new Date(a.attempt_date || 0)
    })
  }, [leads, search, statusFilter])

  const newCount = leads.filter(l => statusRank(l.status) === 0).length

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-white text-2xl font-bold">Website Failed Orders</h1>
          <p className="text-[#6b7280] text-sm mt-0.5">Failed/timed-out payment attempts — call these leads to help them complete the order</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {['all', 'New', 'Contacted', 'Purchased'].map(f => (
          <button key={f} onClick={() => setStatusFilter(f)}
            className={`text-xs px-3 py-2 rounded-lg border font-medium transition-all capitalize ${statusFilter === f ? 'bg-[#bd0a0a] border-[#bd0a0a] text-white' : 'bg-[#2a2a45] border-[#2a2a45] text-[#9ca3af] hover:text-white'}`}>
            {f === 'all' ? 'All' : f}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
          <p className="text-[#6b7280] text-xs">Total Leads</p>
          <p className="text-white text-2xl font-bold mt-0.5">{leads.length}</p>
        </div>
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4">
          <p className="text-[#6b7280] text-xs">Pending</p>
          <p className="text-orange-400 text-2xl font-bold mt-0.5">{newCount}</p>
        </div>
      </div>

      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7280]" />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, phone, email, product or failure reason..."
          className="w-full bg-[#1a1a2e] border border-[#2a2a45] rounded-lg pl-9 pr-4 py-2.5 text-white text-sm focus:outline-none focus:border-[#bd0a0a] placeholder-[#4b5563]" />
      </div>

      <div className="space-y-2.5">
        {loading ? [...Array(3)].map((_, i) => (
          <div key={i} className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4 animate-pulse h-20" />
        )) : filtered.length === 0 ? (
          <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-10 text-center text-[#6b7280] text-sm">
            No failed payment leads {leads.length === 0 ? 'yet — failed checkout attempts will appear here automatically' : 'match this filter'}
          </div>
        ) : filtered.map(l => (
          <button
            key={l.id}
            type="button"
            onClick={() => setSelectedLead(l)}
            className="w-full text-left bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-4 hover:border-[#3a3a55] active:opacity-70 transition-all touch-manipulation"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-white font-semibold text-sm truncate">{l.buyer_name || 'Unknown'}</p>
                  <span className="text-[#4b5563] text-xs flex-shrink-0">#{l.attempt_id}</span>
                </div>
                <p className="text-[#9ca3af] text-xs mt-1 truncate">{l.product_name}</p>
                <div className="flex items-center gap-3 mt-1 flex-wrap">
                  {l.phone && <span className="text-[#6b7280] text-xs flex items-center gap-1"><Phone size={10} />{l.phone}</span>}
                  <span className="text-red-400/80 text-xs">{l.error_reason || 'Failed'}</span>
                  <span className="text-[#4b5563] text-xs">{safeFormat(l.attempt_date, 'dd MMM yy, hh:mm a')}</span>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                <StatusBadge status={l.status} />
                {l.amount != null && <span className="text-[#f0a500] font-bold text-sm whitespace-nowrap">₹{Number(l.amount).toLocaleString('en-IN')}</span>}
              </div>
            </div>
          </button>
        ))}
      </div>

      <LeadDetailModal
        lead={selectedLead}
        onClose={() => setSelectedLead(null)}
        onSetStatus={handleSetStatus}
        onSaveRemark={handleSaveRemark}
        readOnly={isViewAdmin}
      />
    </div>
  )
}
