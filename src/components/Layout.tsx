import { NavLink, Outlet } from 'react-router-dom';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import {
  Coins,
  History,
  Home,
  ListChecks,
  Sparkles,
  TrendingUp,
  Users,
  Vault,
  Wallet,
} from 'lucide-react';
import Banner from './Banner';
import PriceTicker from './PriceTicker';

const TABS = [
  { to: '/', label: 'Início', icon: Home, end: true },
  { to: '/familia', label: 'Família', icon: Users },
  { to: '/tarefas', label: 'Tarefas', icon: ListChecks },
  { to: '/pote', label: 'Pote', icon: Wallet },
  { to: '/cofre', label: 'Cofre', icon: Vault },
  { to: '/personagens', label: 'Personagens', icon: Sparkles },
  { to: '/defi', label: 'DeFi', icon: TrendingUp },
  { to: '/historico', label: 'Histórico', icon: History },
];

/** Estrutura comum: faixa de demo, topo com navegação e preços, conteúdo. */
export default function Layout() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Banner />
      <header className="border-b border-slate-200 bg-white">
        <div className="h-1.5 bg-gradient-to-r from-violet-600 via-fuchsia-500 to-amber-400" />
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 shadow-sm">
              <Coins className="h-5 w-5 text-white" aria-hidden />
            </span>
            <span className="bg-gradient-to-r from-violet-700 via-fuchsia-600 to-amber-500 bg-clip-text text-lg font-extrabold text-transparent">
              HomeTasks Solana
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <PriceTicker />
            <WalletMultiButton />
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4 pb-2">
          {TABS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${
                  isActive
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`
              }
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
      <footer className="mx-auto max-w-5xl px-4 pb-8 text-center text-xs text-slate-400">
        HomeTasks Solana — demonstração na Solana Devnet. Nenhum valor real
        está envolvido.
      </footer>
    </div>
  );
}
