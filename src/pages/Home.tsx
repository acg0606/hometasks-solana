import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Gamepad2, ListChecks, Sparkles, Users } from 'lucide-react';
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
      {/* Herói gamificado */}
      <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-amber-500 p-5 text-white shadow-lg sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-lg">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-bold uppercase tracking-wide">
              <Gamepad2 className="h-3.5 w-3.5" aria-hidden />
              Sua casa em modo jogo
            </p>
            <h1 className="mt-3 text-2xl font-extrabold leading-tight sm:text-3xl">
              Tarefas viram XP, NFTs e mesada em Solana
            </h1>
            <p className="mt-2 text-sm text-white/85">
              Quem financia a tarefa aprova a conclusão — e quem faz recebe
              90%, com 10% indo para o pote da casa. Crie seu personagem,
              suba de nível e colecione selos.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                to="/familia"
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-bold text-violet-700 shadow hover:bg-violet-50"
              >
                <Users className="h-4 w-4" aria-hidden />
                Criar personagem
              </Link>
              <Link
                to="/tarefas"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-4 py-2 text-sm font-bold text-white ring-1 ring-white/40 hover:bg-white/30"
              >
                <ListChecks className="h-4 w-4" aria-hidden />
                Ver missões
              </Link>
              <Link
                to="/personagens"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-4 py-2 text-sm font-bold text-white ring-1 ring-white/40 hover:bg-white/30"
              >
                <Sparkles className="h-4 w-4" aria-hidden />
                Personagens e NFTs
              </Link>
            </div>
          </div>
          <div className="hidden rounded-2xl bg-white/15 px-4 py-3 text-center ring-1 ring-white/30 sm:block">
            <p className="text-xs font-semibold uppercase tracking-wide text-white/80">
              Tarefas abertas
            </p>
            <p className="text-4xl font-extrabold">{pending}</p>
            <p className="text-xs text-white/80">missões esperando herói</p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-violet-100">
              <Users className="h-3.5 w-3.5 text-violet-600" aria-hidden />
            </span>
            Membros
          </p>
          <p className="mt-1 text-2xl font-bold">{members.length}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-100">
              <ListChecks className="h-3.5 w-3.5 text-sky-600" aria-hidden />
            </span>
            Tarefas abertas
          </p>
          <p className="mt-1 text-2xl font-bold">{pending}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-100">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
            </span>
            Pote da família
          </p>
          <p className="mt-1 text-2xl font-bold">
            {pot.balanceUSDC.toFixed(2)} HTUSD
          </p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-100">
              <Gamepad2 className="h-3.5 w-3.5 text-amber-600" aria-hidden />
            </span>
            Pote da casa (10%)
          </p>
          <p className="mt-1 text-2xl font-bold">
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
        <div className="rounded-2xl border-2 border-dashed border-violet-300 bg-gradient-to-br from-violet-50 to-fuchsia-50 p-6 text-center">
          <Gamepad2 className="mx-auto h-10 w-10 text-violet-400" aria-hidden />
          <p className="mt-2 text-lg font-bold">Crie seu personagem!</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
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
