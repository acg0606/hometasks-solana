import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store';
import WeeklyDigest from '../components/WeeklyDigest';
import Leaderboard from '../components/Leaderboard';

export default function HomePage() {
  const members = useStore((s) => s.members);
  const tasks = useStore((s) => s.tasks);
  const pot = useStore((s) => s.pot);
  const seedDemoFamily = useStore((s) => s.seedDemoFamily);
  const resetAll = useStore((s) => s.resetAll);

  const [seeded, setSeeded] = useState(false);

  const handleSeed = () => {
    seedDemoFamily();
    setSeeded(true);
  };

  const pending = tasks.filter((t) => t.status === 'pending').length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Início</h1>
        <p className="mt-1 text-slate-600">
          Tarefas de casa viram recompensa em USDC na Solana Devnet. Quem
          financia a tarefa aprova a conclusão — e quem faz recebe 90%, com
          10% indo para o pote da casa.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Membros</p>
          <p className="text-2xl font-bold">{members.length}</p>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Tarefas abertas</p>
          <p className="text-2xl font-bold">{pending}</p>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Pote da família</p>
          <p className="text-2xl font-bold">
            {pot.balanceUSDC.toFixed(2)} HTUSD
          </p>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Pote da casa (10%)</p>
          <p className="text-2xl font-bold">
            {pot.houseBalanceUSDC.toFixed(2)} HTUSD
          </p>
        </div>
      </div>

      {seeded && members.length > 0 && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4">
          <p className="font-semibold text-emerald-800">
            Família de exemplo carregada!
          </p>
          <p className="mt-1 text-sm text-emerald-700">
            Cada membro ganhou uma carteira temporária na devnet. Confira os
            endereços:
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium text-emerald-900">{m.name}</span>
                <span className="font-mono text-xs break-all text-emerald-700">
                  {m.walletPublicKey}
                </span>
              </li>
            ))}
          </ul>
          <Link
            to="/familia"
            className="mt-3 inline-block rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Ver família
          </Link>
        </div>
      )}

      <WeeklyDigest />

      <Leaderboard />

      {members.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <p className="font-medium">Nenhuma família cadastrada ainda.</p>
          <p className="mt-1 text-sm text-slate-500">
            Cadastre os membros em Família ou carregue uma família de exemplo
            (carteiras temporárias de devnet) para testar o fluxo.
          </p>
          <button
            type="button"
            onClick={handleSeed}
            className="mt-4 rounded-full bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
          >
            Carregar família de exemplo
          </button>
        </div>
      ) : (
        <div>
          <button
            type="button"
            onClick={resetAll}
            className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Limpar todos os dados (demo)
          </button>
        </div>
      )}
    </div>
  );
}
