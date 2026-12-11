import { useMemo } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter, SolflareWalletAdapter } from '@solana/wallet-adapter-wallets';
import { SOLANA_RPC_URL } from './lib/solana';
import Layout from './components/Layout';
import HomePage from './pages/Home';
import FamilyPage from './pages/Family';
import TasksPage from './pages/Tasks';
import PotPage from './pages/Pot';
import VaultPage from './pages/Vault';
import CharactersPage from './pages/Characters';
import DeFiPage from './pages/DeFi';
import HistoryPage from './pages/History';

export default function App() {
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    [],
  );

  return (
    <ConnectionProvider endpoint={SOLANA_RPC_URL}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL}>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/familia" element={<FamilyPage />} />
                <Route path="/tarefas" element={<TasksPage />} />
                <Route path="/pote" element={<PotPage />} />
                <Route path="/cofre" element={<VaultPage />} />
                <Route path="/personagens" element={<CharactersPage />} />
                <Route path="/defi" element={<DeFiPage />} />
                <Route path="/historico" element={<HistoryPage />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
