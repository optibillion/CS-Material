import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Search, Building2, MapPin, Wallet } from 'lucide-react'
import { useNavigate, useLocation } from 'react-router-dom'

function computeTotals(inst) {
  const alts = inst.allotments || []
  const manual = inst.distributor_manual_entries || []
  const totalGiven = alts.filter(a => (a.qty || 0) > 0).reduce((s, a) => s + a.qty, 0)
  const totalReturned = alts.filter(a => (a.qty || 0) < 0).reduce((s, a) => s + Math.abs(a.qty), 0)
  const autoOwed = alts.reduce((s, a) => {
    const mrp = a.unit_mrp ?? a.books?.mrp ?? 0
    const disc = a.discount_pct || 0
    return s + +(mrp * (1 - disc / 100)).toFixed(2) * (a.qty || 0)
  }, 0)
  const manualGiven = manual.filter(m => m.entry_type === 'given').reduce((s, m) => s + Number(m.amount || 0), 0)
  const manualReceived = manual.filter(m => m.entry_type === 'received').reduce((s, m) => s + Number(m.amount || 0), 0)
  const totalOwed = autoOwed + manualGiven
  const totalReceived = (inst.distributor_payments || []).reduce((s, p) => s + Number(p.amount || 0), 0) + manualReceived
  const outstanding = totalOwed - totalReceived
  return { totalGiven, totalReturned, totalOwed, totalReceived, outstanding }
}

export default function DistributorsLedger() {
  const [institutions, setInstitutions] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const basePath = location.pathname.startsWith('/admin') ? '/admin'
    : location.pathname.startsWith('/accountant') ? '/accountant'
    : '/issuer'

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    setLoading(true)
    const { data } = await supabase
      .from('institutions')
      .select('*, allotments(qty, unit_mrp, discount_pct, books(mrp)), distributor_payments(amount), distributor_manual_entries(entry_type, amount)')
      .order('created_at', { ascending: false })
    setInstitutions(data || [])
    setLoading(false)
  }

  const filtered = institutions.filter(i =>
    i.name?.toLowerCase().includes(search.toLowerCase()) ||
    i.location?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div>
        <h1 className="text-white text-2xl font-bold">Distributors Ledger</h1>
        <p className="text-[#6b7280] text-sm mt-0.5">{institutions.length} distributor{institutions.length !== 1 ? 's' : ''} · money given, received &amp; outstanding</p>
      </div>

      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7280]" />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or location..."
          className="w-full bg-[#1a1a2e] border border-[#2a2a45] rounded-lg pl-9 pr-4 py-2.5 text-white text-sm focus:outline-none focus:border-[#bd0a0a] placeholder-[#4b5563]" />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-5 h-40 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-12 text-center">
          <Wallet size={32} className="text-[#2a2a45] mx-auto mb-3" />
          <p className="text-[#6b7280] text-sm">{search ? 'No distributors match your search' : 'No distributors yet'}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(inst => {
            const { totalGiven, totalReturned, outstanding } = computeTotals(inst)
            return (
              <button key={inst.id} onClick={() => navigate(`${basePath}/distributors-ledger/${inst.id}`)}
                className="bg-[#1a1a2e] border border-[#2a2a45] rounded-xl p-5 text-left hover:border-[#bd0a0a]/50 hover:bg-[#1f1f35] transition-all group">
                <div className="flex items-start justify-between mb-3">
                  <div className="w-10 h-10 rounded-lg bg-[#bd0a0a]/10 flex items-center justify-center flex-shrink-0">
                    <Building2 size={20} className="text-[#bd0a0a]" />
                  </div>
                  <span className="text-xs bg-[#2a2a45] text-[#9ca3af] px-2 py-0.5 rounded-full">
                    {totalGiven - totalReturned} with them
                  </span>
                </div>
                <p className="text-white font-semibold text-sm truncate">{inst.name}</p>
                {inst.location && (
                  <p className="text-[#6b7280] text-xs mt-1 flex items-center gap-1">
                    <MapPin size={10} /> {inst.location}
                  </p>
                )}
                <div className="flex items-center justify-between mt-4 pt-3 border-t border-[#2a2a45]">
                  <div>
                    <p className="text-[#6b7280] text-[10px] uppercase tracking-wide">Outstanding</p>
                    <p className={`text-base font-bold mt-0.5 ${outstanding > 0 ? 'text-[#f0a500]' : 'text-emerald-400'}`}>
                      ₹{Math.round(Math.abs(outstanding)).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <Wallet size={16} className="text-[#4b5563] group-hover:text-[#bd0a0a] transition-all" />
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
