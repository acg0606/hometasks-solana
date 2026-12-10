// Ranking da família por XP — quem mais concluiu tarefas e acumulou
// pontos. O membro "casa" não entra no ranking (ele não faz tarefas,
// só acumula os 10%). Desempate: mais tarefas concluídas, depois nome.
// Regras de XP: ver lib/gamification.ts (10 XP + 1 XP a cada R$ 5,00;
// nível = floor(XP/100) + 1).

import { useMemo } from 'react';
import { Crown, Flame, Trophy } from 'lucide-react';
import { useStore } from '../store';
import { completedCount, xpToNextLevel } from '../lib/gamification';

const MEDAL = ['🥇', '🥈', '🥉'];

export default function Leaderboard() {
  const members = useStore((s) => s.members);
  const tasks = useStore((s) => s.tasks);

  const ranking = useMemo(() => {
    return members
      .filter((m) => m.role !== 'casa')
      .map((m) => ({
        member: m,
        done: completedCount(m.id, tasks),
      }))
      .sort((a, b) => {
        if (b.member.xp !== a.member.xp) return b.member.xp - a.member.xp;
        if (b.done !== a.done) return b.done - a.done;
        return a.member.name.localeCompare(b.member.name, 'pt-BR');
      });
  }, [members, tasks]);

  if (ranking.length === 0) return null;

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold">
        <Trophy className="h-5 w-5 text-amber-500" aria-hidden />
        Ranking da família
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        Por XP: cada tarefa concluída vale 10 XP + 1 XP a cada R$ 5,00 de
        recompensa. Nível = a cada 100 XP. A sequência conta os dias
        seguidos com tarefa concluída.
      </p>
      <ol className="mt-3 space-y-2">
        {ranking.map(({ member, done }, i) => (
          <li
            key={member.id}
            className={`flex flex-wrap items-center gap-3 rounded-lg px-3 py-2 ${
              i === 0 ? 'bg-amber-50' : 'bg-slate-50'
            }`}
          >
            <span className="w-7 text-center text-lg" aria-hidden>
              {MEDAL[i] ?? `${i + 1}º`}
            </span>
            {member.photoDataUrl ? (
              <img
                src={member.photoDataUrl}
                alt={`Foto de ${member.name}`}
                className="h-9 w-9 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-100 text-sm font-bold text-violet-700">
                {member.name.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                {member.name}
                {i === 0 && (
                  <Crown className="h-4 w-4 text-amber-500" aria-hidden />
                )}
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">
                  Nv. {member.level}
                </span>
              </span>
              <span className="block text-xs text-slate-500">
                {member.xp} XP · faltam {xpToNextLevel(member.xp)} XP para o
                nível {member.level + 1} · {done} tarefa(s) concluída(s)
              </span>
            </span>
            {member.streak > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
                <Flame className="h-3.5 w-3.5" aria-hidden />
                {member.streak} dia(s) de sequência
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
