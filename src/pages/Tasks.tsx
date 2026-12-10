// Página de tarefas: criar, assumir, concluir com fotos e aprovar com
// pagamento real na devnet (90% executor / 10% casa, em HTUSD — USDC de
// demonstração). O financiador da tarefa é quem aprova: o botão de
// aprovar só aparece para ele, e lib/payout.ts recusa qualquer outro.

import { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { useStore } from '../store';
import type { Task, TaskCategory, TaskStatus } from '../types';
import { brlToUsdc } from '../lib/prices';
import { getPotBalance } from '../lib/demoToken';
import { executeTaskPayout, rejectTaskApproval } from '../lib/payout';
import { mintTaskBadge } from '../lib/nft';
import { getConnection, keypairFromSecretBase58 } from '../lib/solana';
import TaskCard, { CATEGORY_LABELS } from '../components/TaskCard';

const ACTING_MEMBER_KEY = 'hometasks-solana-acting-member';

const CATEGORIES = Object.keys(CATEGORY_LABELS) as TaskCategory[];

const FILTERS: { key: TaskStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'Todas' },
  { key: 'pending', label: 'Pendentes' },
  { key: 'claimed', label: 'Assumidas' },
  { key: 'awaiting_approval', label: 'Aguardando aprovação' },
  { key: 'completed', label: 'Concluídas' },
];

function tomorrowISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export default function TasksPage() {
  const members = useStore((s) => s.members);
  const tasks = useStore((s) => s.tasks);
  const pot = useStore((s) => s.pot);
  const prices = useStore((s) => s.prices);
  const addTask = useStore((s) => s.addTask);
  const updateTask = useStore((s) => s.updateTask);
  const setPot = useStore((s) => s.setPot);
  const addHistoryEntry = useStore((s) => s.addHistoryEntry);

  // Quem está usando o app agora (persiste entre visitas).
  const [actingMemberId, setActingMemberId] = useState<string>(() => {
    try {
      return window.localStorage.getItem(ACTING_MEMBER_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const actingMember =
    members.find((m) => m.id === actingMemberId) ?? members[0] ?? null;

  useEffect(() => {
    if (actingMember) {
      try {
        window.localStorage.setItem(ACTING_MEMBER_KEY, actingMember.id);
      } catch {
        // Sem localStorage: a escolha vive só nesta sessão.
      }
    }
  }, [actingMember]);

  // Formulário de criação
  const [showForm, setShowForm] = useState(false);
  const [funderId, setFunderId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TaskCategory>('limpeza');
  const [dueDate, setDueDate] = useState(tomorrowISO());
  const [rewardBRL, setRewardBRL] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Filtro + pagamento
  const [filter, setFilter] = useState<TaskStatus | 'all'>('all');
  const [payingTaskId, setPayingTaskId] = useState<string | null>(null);
  const [payoutErrors, setPayoutErrors] = useState<Record<string, string>>({});
  const [syncingPot, setSyncingPot] = useState(false);
  const [potSyncMsg, setPotSyncMsg] = useState<string | null>(null);
  // Selo NFT da tarefa: aviso por tarefa quando a cunhagem falha
  // (o pagamento já foi feito — o selo é tentado de novo sem pagar 2x).
  const [badgeWarnings, setBadgeWarnings] = useState<Record<string, string>>({});
  const [badgeRetryingId, setBadgeRetryingId] = useState<string | null>(null);

  const rewardBRLNum = Number(rewardBRL);
  const rewardUSDC =
    Number.isFinite(rewardBRLNum) && rewardBRLNum > 0
      ? brlToUsdc(rewardBRLNum, prices)
      : 0;
  const rewardSOL =
    Number.isFinite(rewardBRLNum) && rewardBRLNum > 0 && prices.solBRL > 0
      ? rewardBRLNum / prices.solBRL
      : 0;
  const rewardExceedsPot = rewardUSDC > 0 && rewardUSDC > pot.balanceUSDC;

  const visibleTasks = useMemo(
    () =>
      (filter === 'all'
        ? tasks
        : tasks.filter((t) => t.status === filter)
      ).slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [tasks, filter],
  );

  function resetForm() {
    setFunderId('');
    setTitle('');
    setDescription('');
    setCategory('limpeza');
    setDueDate(tomorrowISO());
    setRewardBRL('');
    setFormError(null);
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const funder = funderId || actingMember?.id || '';
    if (!funder) {
      setFormError('Escolha quem vai financiar a tarefa.');
      return;
    }
    if (!title.trim()) {
      setFormError('Dê um título para a tarefa.');
      return;
    }
    if (!dueDate) {
      setFormError('Escolha a data limite.');
      return;
    }
    if (!Number.isFinite(rewardBRLNum) || rewardBRLNum <= 0) {
      setFormError('A recompensa em reais precisa ser maior que zero.');
      return;
    }
    if (rewardUSDC <= 0) {
      setFormError('Não foi possível converter a recompensa — tente novamente.');
      return;
    }
    const created = addTask({
      title: title.trim(),
      description: description.trim(),
      category,
      dueDate,
      rewardBRL: Math.round(rewardBRLNum * 100) / 100,
      rewardUSDC: Math.round(rewardUSDC * 100) / 100,
      funderId: funder,
      createdAt: new Date().toISOString(),
    });
    addHistoryEntry({
      taskId: created.id,
      taskTitle: created.title,
      kind: 'created',
      funderId: funder,
      rewardBRL: created.rewardBRL,
      rewardUSDC: created.rewardUSDC,
    });
    resetForm();
    setShowForm(false);
  }

  function handleClaim(task: Task) {
    if (!actingMember) return;
    updateTask(task.id, { assigneeId: actingMember.id, status: 'claimed' });
    addHistoryEntry({
      taskId: task.id,
      taskTitle: task.title,
      kind: 'claimed',
      doerId: actingMember.id,
      funderId: task.funderId,
      rewardBRL: task.rewardBRL,
      rewardUSDC: task.rewardUSDC,
    });
  }

  function handleComplete(task: Task, photoBefore: string, photoAfter: string) {
    updateTask(task.id, {
      photoBefore,
      photoAfter,
      status: 'awaiting_approval',
      rejectionNote: undefined,
    });
    addHistoryEntry({
      taskId: task.id,
      taskTitle: task.title,
      kind: 'awaiting_approval',
      doerId: task.assigneeId,
      funderId: task.funderId,
      rewardBRL: task.rewardBRL,
      rewardUSDC: task.rewardUSDC,
    });
  }

  async function handleApprove(task: Task) {
    if (!actingMember || payingTaskId) return;
    setPayingTaskId(task.id);
    setPayoutErrors((prev) => ({ ...prev, [task.id]: '' }));
    try {
      await executeTaskPayout({
        taskId: task.id,
        actingMemberId: actingMember.id,
      });
      setPayoutErrors((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
      // Pagamento feito: tenta cunhar o selo NFT da tarefa para o
      // executor. Se falhar (ex.: sem SOL de teste), o pagamento NÃO
      // é desfeito — fica o aviso com botão de tentar de novo.
      setBadgeRetryingId(task.id);
      try {
        await tryMintBadge(task);
        setBadgeWarnings((prev) => {
          const next = { ...prev };
          delete next[task.id];
          return next;
        });
      } catch (err) {
        setBadgeWarnings((prev) => ({
          ...prev,
          [task.id]:
            'Pagamento feito, selo NFT pendente — tente novamente. ' +
            (err instanceof Error ? err.message : String(err)),
        }));
      } finally {
        setBadgeRetryingId(null);
      }
    } catch (err) {
      setPayoutErrors((prev) => ({
        ...prev,
        [task.id]: err instanceof Error ? err.message : String(err),
      }));
    } finally {
      setPayingTaskId(null);
    }
  }

  /**
   * Cria o selo NFT da tarefa concluída na devnet, com a carteira
   * temporária do executor (que paga as taxas e recebe o selo).
   * Idempotente: se a tarefa já tem `badgeMint`, não faz nada.
   * Nunca inventa mint: em caso de erro, lança e nada é gravado.
   */
  async function tryMintBadge(task: Task): Promise<void> {
    const state = useStore.getState();
    const fresh = state.tasks.find((t) => t.id === task.id);
    if (!fresh) throw new Error('Tarefa não encontrada.');
    if (fresh.badgeMint) return;
    const doer = fresh.assigneeId
      ? state.members.find((m) => m.id === fresh.assigneeId)
      : undefined;
    if (!doer?.walletSecretKeyBase58) {
      throw new Error(
        'O executor não tem carteira de demonstração salva para assinar o selo.',
      );
    }
    const doerKeypair = keypairFromSecretBase58(doer.walletSecretKeyBase58);
    const result = await mintTaskBadge(getConnection(), doerKeypair, fresh);
    useStore.getState().updateTask(fresh.id, {
      badgeMint: result.mint,
      badgeMintTx: result.signature,
    });
  }

  /** Tentativa manual do selo, a partir do aviso no cartão da tarefa. */
  async function handleRetryBadge(task: Task) {
    if (badgeRetryingId) return;
    setBadgeRetryingId(task.id);
    try {
      await tryMintBadge(task);
      setBadgeWarnings((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    } catch (err) {
      setBadgeWarnings((prev) => ({
        ...prev,
        [task.id]:
          'Pagamento feito, selo NFT pendente — tente novamente. ' +
          (err instanceof Error ? err.message : String(err)),
      }));
    } finally {
      setBadgeRetryingId(null);
    }
  }

  function handleReject(task: Task, note: string) {
    if (!actingMember) return;
    try {
      rejectTaskApproval({
        taskId: task.id,
        actingMemberId: actingMember.id,
        note,
      });
    } catch (err) {
      setPayoutErrors((prev) => ({
        ...prev,
        [task.id]: err instanceof Error ? err.message : String(err),
      }));
    }
  }

  async function handleSyncPot() {
    setSyncingPot(true);
    setPotSyncMsg(null);
    try {
      const onChain = await getPotBalance();
      setPot({ balanceUSDC: onChain, houseBalanceUSDC: pot.houseBalanceUSDC });
      setPotSyncMsg(
        `Saldo do pote atualizado pela devnet: ${onChain.toFixed(2)} HTUSD.`,
      );
    } catch {
      setPotSyncMsg(
        'Não foi possível ler o saldo na devnet. Tente novamente.',
      );
    } finally {
      setSyncingPot(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Tarefas</h1>
        <p className="mt-1 text-slate-600">
          Quem financia escolhe a tarefa e aprova a conclusão. Quem faz
          assume, envia foto do antes e do depois e recebe 90% da recompensa
          em USDC de demonstração (HTUSD) na devnet — 10% vão para o pote da
          casa.
        </p>
      </div>

      {members.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <p className="font-medium">Nenhuma família cadastrada ainda.</p>
          <p className="mt-1 text-sm text-slate-500">
            Cadastre os membros em Família ou carregue uma família de exemplo
            na página inicial para testar o fluxo.
          </p>
        </div>
      ) : (
        <>
          {/* Quem está agindo + saldo do pote */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 shadow-sm">
            <label className="flex flex-1 flex-col gap-1 text-sm font-medium sm:max-w-xs">
              Você está agindo como
              <select
                value={actingMember?.id ?? ''}
                onChange={(e) => setActingMemberId(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.role === 'casa' ? ' (pote da casa)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <div className="text-sm">
              <p className="text-slate-500">Pote da família</p>
              <p className="text-lg font-bold">
                {pot.balanceUSDC.toFixed(2)} HTUSD
                <span className="ml-1 text-xs font-normal text-slate-400">
                  (USDC de demonstração)
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSyncPot()}
              disabled={syncingPot}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${syncingPot ? 'animate-spin' : ''}`}
                aria-hidden
              />
              {syncingPot ? 'Lendo devnet…' : 'Atualizar saldo da devnet'}
            </button>
          </div>
          {potSyncMsg && (
            <p className="text-sm text-slate-600">{potSyncMsg}</p>
          )}

          {/* Criar tarefa */}
          <div>
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700"
            >
              <Plus className="h-4 w-4" aria-hidden />
              {showForm ? 'Fechar formulário' : 'Criar tarefa'}
            </button>

            {showForm && (
              <form
                onSubmit={handleCreate}
                className="mt-3 space-y-4 rounded-xl bg-white p-4 shadow-sm sm:p-5"
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-medium">
                    Quem financia (e aprova)
                    <select
                      value={funderId || actingMember?.id || ''}
                      onChange={(e) => setFunderId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                    >
                      {members
                        .filter((m) => m.role !== 'casa')
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="block text-sm font-medium">
                    Categoria
                    <select
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value as TaskCategory)
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {CATEGORY_LABELS[c]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm font-medium sm:col-span-2">
                    Título
                    <input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Ex.: Lavar a louça do almoço"
                      maxLength={80}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                  <label className="block text-sm font-medium sm:col-span-2">
                    Descrição
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={2}
                      placeholder="O que precisa ser feito?"
                      maxLength={300}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Data limite
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Recompensa (R$)
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0.5"
                      step="0.5"
                      value={rewardBRL}
                      onChange={(e) => setRewardBRL(e.target.value)}
                      placeholder="Ex.: 10"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                </div>

                {rewardUSDC > 0 && (
                  <div className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-950">
                    <p>
                      ≈ <strong>{rewardUSDC.toFixed(2)} HTUSD</strong>{' '}
                      (USDC de demonstração)
                      {rewardSOL > 0 && (
                        <> · ≈ {rewardSOL.toFixed(4)} SOL</>
                      )}
                    </p>
                    <p className="text-xs text-violet-800/70">
                      Cotação: CoinGecko
                      {prices.stale
                        ? ' (valores de referência — sem cotação ao vivo no momento)'
                        : ''}
                      . Na aprovação, o executor recebe 90% (
                      {(rewardUSDC * 0.9).toFixed(2)} HTUSD) e a casa 10% (
                      {(rewardUSDC * 0.1).toFixed(2)} HTUSD).
                    </p>
                  </div>
                )}

                {rewardExceedsPot && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
                    Atenção: a recompensa ({rewardUSDC.toFixed(2)} HTUSD) é
                    maior que o saldo do pote ({pot.balanceUSDC.toFixed(2)}{' '}
                    HTUSD). A tarefa pode ser criada, mas o pagamento na
                    aprovação vai falhar até o pote ser abastecido.
                  </p>
                )}

                {formError && (
                  <p className="text-sm text-rose-700">{formError}</p>
                )}

                <button
                  type="submit"
                  className="rounded-full bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700"
                >
                  Criar tarefa
                </button>
              </form>
            )}
          </div>

          {/* Filtros */}
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-full px-3 py-1.5 text-sm font-medium ${
                  filter === key
                    ? 'bg-violet-600 text-white'
                    : 'bg-white text-slate-600 shadow-sm hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Lista */}
          {visibleTasks.length === 0 ? (
            <p className="rounded-xl bg-white p-6 text-center text-sm text-slate-500 shadow-sm">
              Nenhuma tarefa nesta categoria ainda.
            </p>
          ) : (
            <div className="space-y-4">
              {visibleTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  members={members}
                  actingMember={actingMember}
                  payoutBusy={payingTaskId === task.id}
                  payoutError={payoutErrors[task.id] ?? null}
                  badgeWarning={badgeWarnings[task.id] ?? null}
                  badgeRetrying={badgeRetryingId === task.id}
                  onRetryBadge={(t) => void handleRetryBadge(t)}
                  onClaim={handleClaim}
                  onComplete={handleComplete}
                  onApprove={(t) => void handleApprove(t)}
                  onReject={handleReject}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
