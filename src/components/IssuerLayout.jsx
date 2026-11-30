import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { brand } from '../lib/brand'
import { LayoutDashboard, Users, ShoppingCart, LogOut, Menu, X, Building2, Archive, Tag, ShoppingBag, Boxes, Globe, PhoneMissed, Wallet } from 'lucide-react'
import { useState } from 'react'
import UniversalSearch from './UniversalSearch'
import { useNewOrdersCount } from '../hooks/useNewOrdersCount'
import { useNewFailedOrdersCount } from '../hooks/useNewFailedOrdersCount'

const baseNavItems = [
  { to: '/issuer', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/issuer/students', label: 'Students', icon: Users },
  { to: '/issuer/sales', label: 'Record Sale', icon: ShoppingCart },
  { to: '/issuer/bags', label: 'Bags', icon: ShoppingBag },
]

export default function IssuerLayout() {
  const { profile, logout, allotmentAccess, stockAccess, priceAccess, ledgerAccess, websiteOrdersAccess, failedOrdersAccess, internalAccess } = useAuthStore()
  const newOrdersCount = useNewOrdersCount(websiteOrdersAccess)
  const newFailedOrdersCount = useNewFailedOrdersCount(failedOrdersAccess)
  const navItems = [
    ...baseNavItems,
    ...(allotmentAccess ? [{ to: '/issuer/allotments', label: 'Distributors', icon: Building2 }] : []),
    ...(ledgerAccess ? [{ to: '/issuer/distributors-ledger', label: 'Distributors Ledger', icon: Wallet }] : []),
    ...(stockAccess ? [{ to: '/issuer/inventory', label: 'Inventory', icon: Archive }] : []),
    ...(priceAccess ? [{ to: '/issuer/books', label: 'Book Prices', icon: Tag }] : []),
    ...(websiteOrdersAccess ? [{ to: '/issuer/website-orders', label: 'Website Orders', icon: Globe }] : []),
    ...(failedOrdersAccess ? [{ to: '/issuer/website-failed-orders', label: 'Website Failed Orders', icon: PhoneMissed }] : []),
    ...(internalAccess ? [{ to: '/issuer/internal', label: 'Internal', icon: Boxes }] : []),
  ]
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <div className="flex h-screen bg-[#12121f] overflow-hidden">
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/60 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={`fixed lg:static inset-y-0 left-0 z-50 w-72 bg-[#1a1a2e] border-r border-[#2a2a45] flex flex-col transform transition-transform duration-200 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0`}>
        <div className="p-5 border-b border-[#2a2a45] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={brand.logo} alt="Champion Square" className="w-9 h-9 object-contain" />
            <div>
              <p className="text-white font-semibold text-sm leading-tight">Champion Square</p>
              <p className="text-[#f0a500] text-xs font-medium">Material System</p>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-[#6b7280] hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[#2a2a45]">
          <span className="text-xs bg-[#f0a500]/20 text-[#f0a500] border border-[#f0a500]/30 px-2 py-1 rounded-full font-medium">
            Issuer
          </span>
        </div>

        {/* Universal Search */}
        <div className="px-3 py-3 border-b border-[#2a2a45]">
          <UniversalSearch />
        </div>

        <nav className="flex-1 py-3 px-3 space-y-0.5">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  isActive ? 'bg-[#bd0a0a] text-white' : 'text-[#9ca3af] hover:bg-[#2a2a45] hover:text-white'
                }`
              }
            >
              <Icon size={17} />
              <span className="flex-1">{label}</span>
              {to === '/issuer/website-orders' && newOrdersCount > 0 && (
                <span className="bg-[#bd0a0a] text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">
                  {newOrdersCount > 99 ? '99+' : newOrdersCount}
                </span>
              )}
              {to === '/issuer/website-failed-orders' && newFailedOrdersCount > 0 && (
                <span className="bg-orange-500 text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">
                  {newFailedOrdersCount > 99 ? '99+' : newFailedOrdersCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-[#2a2a45]">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-8 h-8 rounded-full bg-[#f0a500] flex items-center justify-center text-black text-sm font-bold">
              {profile?.name?.[0]?.toUpperCase() || 'I'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white text-sm font-medium truncate">{profile?.name}</p>
              <p className="text-[#6b7280] text-xs truncate">{profile?.username}</p>
            </div>
          </div>
          <button onClick={() => { logout(); navigate('/login') }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[#6b7280] hover:bg-[#2a2a45] hover:text-red-400 text-sm transition-all">
            <LogOut size={15} /> Logout
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Mobile top bar */}
        <div className="lg:hidden flex items-center gap-3 px-4 py-3 bg-[#1a1a2e] border-b border-[#2a2a45]">
          <button onClick={() => setSidebarOpen(true)} className="text-[#9ca3af] hover:text-white flex-shrink-0">
            <Menu size={22} />
          </button>
          <div className="flex-1">
            <UniversalSearch />
          </div>
          <div className="w-8 h-8 rounded-full bg-[#f0a500] flex items-center justify-center text-black text-xs font-bold flex-shrink-0">
            {profile?.name?.[0]?.toUpperCase() || 'I'}
          </div>
        </div>

        <main className="flex-1 overflow-y-auto pb-24 lg:pb-0">
          <Outlet />
        </main>

        {/* Mobile bottom nav */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 bg-[#1a1a2e] border-t border-[#2a2a45] z-30">
          <div className="flex items-center justify-around px-2 py-2">
            {navItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive }) =>
                  `relative flex flex-col items-center gap-1 px-3 py-1.5 rounded-lg transition-all ${
                    isActive ? 'text-[#bd0a0a]' : 'text-[#6b7280]'
                  }`
                }
              >
                <span className="relative">
                  <Icon size={20} />
                  {to === '/issuer/website-orders' && newOrdersCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 bg-[#bd0a0a] text-white text-[9px] font-bold rounded-full min-w-[15px] h-[15px] flex items-center justify-center px-0.5">
                      {newOrdersCount > 99 ? '99+' : newOrdersCount}
                    </span>
                  )}
                  {to === '/issuer/website-failed-orders' && newFailedOrdersCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 bg-orange-500 text-white text-[9px] font-bold rounded-full min-w-[15px] h-[15px] flex items-center justify-center px-0.5">
                      {newFailedOrdersCount > 99 ? '99+' : newFailedOrdersCount}
                    </span>
                  )}
                </span>
                <span className="text-xs">{label}</span>
              </NavLink>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}