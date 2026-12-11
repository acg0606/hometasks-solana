// Ranking da família por XP — quem mais concluiu tarefas e acumulou
// pontos. O membro "casa" não entra no ranking (ele não faz tarefas,
// só acumula os 10%). Desempate: mais tarefas concluídas, depois nome.
// Regras de XP: ver lib/gamification.ts (10 XP + 1 XP a cada R$ 5,00;
// nível = floor(XP/100) + 1).
// Os 3 primeiros sobem ao pódio; o restante aparece em lista.

import { useMemo } from 'react';
import { Crown, Flame, Medal, Trophy } from 'lucide-react';
import { useStore } from '../store';
import { completedCount, xpToNextLevel } from '../lib/gamification';
import { MemberImage } from './Avatar';
import { XpBar } from './XpBar';

const PODIUM = [
  { place: 1, height: 'h-36', ring: 'ring-amber-400', chip: 'bg-amber-400 text-amber-950', label: '1º lugar' },
  { place: 2, height: 'h-28', ring: 'ring-slate-300', chip: 'bg-slate-300 text-slate-800', label: '2º lugar' },
  { place: 3, height: 'h-24', ring: 'ring-orange-300', chip: 'bg-orange-300 text-orange-950', label: '3º lugar' },
] as const;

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

  const podium = ranking.slice(0, 3);
  const rest = ranking.slice(3);
  // Ordem visual do pódio: 2º, 1º, 3º.
  const podiumOrder = [podium[1], podium[0], podium[2]].filter(Boolean);

  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold">
        <Trophy className="h-5 w-5 text-amber-500" aria-hidden />
        Ranking da família
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        Por XP: cada tarefa concluída vale 10 XP + 1 XP a cada R$ 5,00 de
        recompensa. Nível = a cada 100 XP. A sequência conta os dias
        seguidos com tarefa concluída.
      </p>

      {podium.length > 0 && (
        <div className="mt-4 flex items-end justify-center gap-3 sm:gap-4">
          {podiumOrder.map((entry) => {
            if (!entry) return null;
            const i = ranking.indexOf(entry);
            const style = PODIUM[i];
            return (
              <div key={entry.member.id} className="flex w-24 flex-col items-center sm:w-28">
                <div className="relative">
                  <MemberImage
                    member={entry.member}
                    size={i === 0 ? 72 : 60}
                    className={`rounded-full ring-4 ${style.ring}`}
                  />
                  {i === 0 && (
                    <Crown
                      className="absolute -top-4 left-1/2 h-6 w-6 -translate-x-1/2 text-amber-500"
                      aria-hidden
                    />
                  )}
                  <span
                    className={`absolute -right-2 -bottom-1 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold shadow ${style.chip}`}
                  >
                    {style.place}
                  </span>
                </div>
                <p className="mt-2 max-w-full truncate text-sm font-bold">
                  {entry.member.name}
                </p>
                <p className="text-xs text-slate-500">
                  Nv. {entry.member.level} · {entry.member.xp} XP
                </p>
                <div
                  className={`mt-2 w-full rounded-t-xl bg-gradient-to-b from-violet-100 to-violet-50 ${style.height} flex flex-col items-center justify-start pt-2`}
                >
                  <Medal className="h-5 w-5 text-violet-400" aria-hidden />
                  <span className="mt-1 text-xs font-semibold text-violet-700">
                    {entry.done} tarefa(s)
                  </span>
                  {entry.member.streak > 0 && (
                    <span className="mt-1 inline-flex items-center gap-0.5 text-xs font-semibold text-orange-600">
                      <Flame className="h-3.5 w-3.5" aria-hidden />
                      {entry.member.streak}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {rest.length > 0 && (
        <ol className="mt-4 space-y-2">
          {rest.map(({ member, done }, idx) => {
            const i = idx + 3;
            return (
              <li
                key={member.id}
                className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-3 py-2"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-700">
                  {i + 1}
                </span>
                <MemberImage member={member} size={36} className="rounded-full" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                    {member.name}
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">
                      Nv. {member.level}
                    </span>
                  </span>
                  <span className="block text-xs text-slate-500">
                    {member.xp} XP · faltam {xpToNextLevel(member.xp)} XP para
                    o nível {member.level + 1} · {done} tarefa(s) concluída(s)
                  </span>
                </span>
                {member.streak > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
                    <Flame className="h-3.5 w-3.5" aria-hidden />
                    {member.streak} dia(s) de sequência
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {podium.length > 0 && rest.length === 0 && (
        <div className="mt-4 space-y-2">
          {podium.map(({ member }) => (
            <XpBar key={member.id} xp={member.xp} level={member.level} className="rounded-xl bg-slate-50 px-3 py-2" />
          ))}
        </div>
      )}
    </section>
  );
}
