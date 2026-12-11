// Cartão de uma tarefa: mostra recompensa, fotos de antes/depois,
// status e as ações do fluxo (assumir, concluir com fotos, aprovar com
// pagamento na devnet, rejeitar). A regra "só o financiador aprova" é
// aplicada aqui na interface E em lib/payout.ts (lado da lógica).

import { useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Camera,
  Check,
  Clock,
  Coins,
  ExternalLink,
  ImagePlus,
  Loader2,
  User,
  X,
} from 'lucide-react';
import type { Member, Task, TaskCategory } from '../types';
import { solscanAccountUrl, solscanTxUrl } from '../lib/solana';

export const CATEGORY_LABELS: Record<TaskCategory, string> = {
  limpeza: 'Limpeza',
  cozinha: 'Cozinha',
  pets: 'Pets',
  jardim: 'Jardim',
  estudos: 'Estudos',
  compras: 'Compras',
  outros: 'Outros',
};

const STATUS_LABELS: Record<Task['status'], { label: string; classes: string }> = {
  pending: { label: 'Pendente', classes: 'bg-slate-100 text-slate-700' },
  claimed: { label: 'Assumida', classes: 'bg-sky-100 text-sky-800' },
  awaiting_approval: { label: 'Aguardando aprovação', classes: 'bg-amber-100 text-amber-800' },
  completed: { label: 'Concluída', classes: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Rejeitada', classes: 'bg-rose-100 text-rose-800' },
};

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR');
}

function shortKey(key: string): string {
  return key.length > 12 ? `${key.slice(0, 4)}…${key.slice(-4)}` : key;
}

/**
 * Reduz uma imagem para no máximo 512px no maior lado e devolve um
 * data URL JPEG — as fotos de prova ficam leves no localStorage.
 */
export async function downscaleImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxSide = 512;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível processar a foto.');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}

function PhotoThumb({ src, label }: { src: string; label: string }) {
  return (
    <a href={src} target="_blank" rel="noreferrer" className="group block">
      <img
        src={src}
        alt={label}
        className="h-24 w-full rounded-lg border border-slate-200 object-cover"
      />
      <span className="mt-1 block text-center text-xs text-slate-500 group-hover:text-violet-700">
        {label} — tocar para ampliar
      </span>
    </a>
  );
}

export interface TaskCardProps {
  task: Task;
  members: Member[];
  /** Membro que está usando o app agora (quem age). */
  actingMember: Member | null;
  /** True enquanto o pagamento desta tarefa está em andamento. */
  payoutBusy: boolean;
  /** Erro do último pagamento tentado (PT-BR), se houver. */
  payoutError?: string | null;
  /** Aviso quando o pagamento foi feito mas o selo NFT ficou pendente. */
  badgeWarning?: string | null;
  /** True enquanto uma (nova) tentativa de cunhar o selo está em andamento. */
  badgeRetrying?: boolean;
  /** Tenta cunhar o selo NFT da tarefa de novo (pagamento já feito). */
  onRetryBadge?: (task: Task) => void;
  onClaim: (task: Task) => void;
  onComplete: (task: Task, photoBefore: string, photoAfter: string) => void;
  onApprove: (task: Task) => void;
  onReject: (task: Task, note: string) => void;
}

export default function TaskCard({
  task,
  members,
  actingMember,
  payoutBusy,
  payoutError,
  badgeWarning,
  badgeRetrying,
  onRetryBadge,
  onClaim,
  onComplete,
  onApprove,
  onReject,
}: TaskCardProps) {
  const [photoBefore, setPhotoBefore] = useState<string | null>(task.photoBefore ?? null);
  const [photoAfter, setPhotoAfter] = useState<string | null>(task.photoAfter ?? null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [showReject, setShowReject] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const beforeInputRef = useRef<HTMLInputElement>(null);
  const afterInputRef = useRef<HTMLInputElement>(null);

  const funder = members.find((m) => m.id === task.funderId);
  const assignee = task.assigneeId
    ? members.find((m) => m.id === task.assigneeId)
    : undefined;
  const status = STATUS_LABELS[task.status];
  const isFunder = !!actingMember && actingMember.id === task.funderId;
  const isAssignee = !!actingMember && actingMember.id === task.assigneeId;
  const canClaim = task.status === 'pending' && !!actingMember;
  const canComplete = task.status === 'claimed' && isAssignee;
  const canReview = task.status === 'awaiting_approval' && isFunder;

  async function handlePhoto(
    file: File | undefined,
    setter: (url: string) => void,
  ) {
    if (!file) return;
    setPhotoError(null);
    try {
      const url = await downscaleImage(file);
      setter(url);
    } catch {
      setPhotoError('Não foi possível ler essa foto. Tente outra imagem.');
    }
  }

  function handleComplete() {
    if (!photoBefore || !photoAfter) {
      setPhotoError('Envie a foto do antes e a do depois para concluir.');
      return;
    }
    onComplete(task, photoBefore, photoAfter);
  }

  return (
    <article className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold">{task.title}</h3>
          <p className="mt-0.5 text-sm text-slate-600">{task.description}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${status.classes}`}
        >
          {status.label}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 px-3 py-1 text-sm font-bold text-amber-950 shadow-sm">
          <Coins className="h-4 w-4" aria-hidden />
          {formatBRL(task.rewardBRL)} · {task.rewardUSDC.toFixed(2)} HTUSD
          <span className="text-xs font-medium text-amber-900/70">(USDC de demonstração)</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="h-4 w-4" aria-hidden />
          até {formatDate(task.dueDate)}
        </span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium">
          {CATEGORY_LABELS[task.category]}
        </span>
      </div>

      <div className="mt-3 space-y-1 text-sm">
        <p className="flex items-center gap-1.5 text-slate-700">
          <User className="h-4 w-4 text-slate-400" aria-hidden />
          Financiador: <strong>{funder?.name ?? '—'}</strong>
          {isFunder && <span className="text-xs text-violet-700">(você)</span>}
          {funder && (
            <span className="text-xs text-slate-400">
              · carteira {shortKey(funder.walletPublicKey)}
            </span>
          )}
        </p>
        {assignee && (
          <p className="flex items-center gap-1.5 text-slate-700">
            <BadgeCheck className="h-4 w-4 text-slate-400" aria-hidden />
            Executor: <strong>{assignee.name}</strong>
            {isAssignee && <span className="text-xs text-violet-700">(você)</span>}
          </p>
        )}
      </div>

      {task.rejectionNote && task.status !== 'completed' && (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          <strong>Devolvida pelo financiador:</strong> {task.rejectionNote}
        </p>
      )}

      {(task.photoBefore || task.photoAfter) && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          {task.photoBefore && <PhotoThumb src={task.photoBefore} label="Antes" />}
          {task.photoAfter && <PhotoThumb src={task.photoAfter} label="Depois" />}
        </div>
      )}

      {task.status === 'completed' && (
        <div className="mt-3 space-y-1 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          <p className="font-semibold">Pagamento concluído na devnet</p>
          <p>
            Executor (90%): {(task.rewardUSDC * 0.9).toFixed(2)} HTUSD
            {task.payoutTxDoer && (
              <>
                {' · '}
                <a
                  href={solscanTxUrl(task.payoutTxDoer)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 font-medium text-emerald-700 underline"
                >
                  ver no Solscan <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </>
            )}
          </p>
          <p>
            Casa (10%): {(task.rewardUSDC * 0.1).toFixed(2)} HTUSD
            {task.payoutTxHouse && (
              <>
                {' · '}
                <a
                  href={solscanTxUrl(task.payoutTxHouse)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 font-medium text-emerald-700 underline"
                >
                  ver no Solscan <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </>
            )}
          </p>
          {task.badgeMint ? (
            <p>
              Selo NFT da tarefa:{' '}
              <a
                href={solscanAccountUrl(task.badgeMint)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 font-medium text-emerald-700 underline"
              >
                {shortKey(task.badgeMint)} <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
              {task.badgeMintTx && (
                <>
                  {' · '}
                  <a
                    href={solscanTxUrl(task.badgeMintTx)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium text-emerald-700 underline"
                  >
                    transação <ExternalLink className="h-3 w-3" aria-hidden />
                  </a>
                </>
              )}
            </p>
          ) : badgeWarning ? (
            <div className="rounded-lg bg-amber-100 px-3 py-2 text-amber-900">
              <p className="flex items-start gap-1.5 font-medium">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {badgeWarning}
              </p>
              {onRetryBadge && (
                <button
                  type="button"
                  onClick={() => onRetryBadge(task)}
                  disabled={badgeRetrying}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {badgeRetrying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  ) : (
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
                  )}
                  {badgeRetrying ? 'Cunhando selo…' : 'Tentar cunhar o selo novamente'}
                </button>
              )}
            </div>
          ) : (
            <p className="text-emerald-800/80">
              Selo NFT da tarefa: a caminho (será registrado aqui).
            </p>
          )}
        </div>
      )}

      {/* --- Ações do fluxo --- */}
      <div className="mt-4 space-y-3">
        {canClaim && (
          <button
            type="button"
            onClick={() => onClaim(task)}
            className="w-full rounded-full bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 sm:w-auto"
          >
            Assumir esta tarefa
          </button>
        )}
        {task.status === 'pending' && !actingMember && (
          <p className="text-sm text-slate-500">
            Escolha quem você é no topo da página para assumir tarefas.
          </p>
        )}
        {task.status === 'claimed' && !isAssignee && assignee && (
          <p className="text-sm text-slate-500">
            Tarefa assumida por {assignee.name}. Aguardando a conclusão com fotos.
          </p>
        )}

        {canComplete && (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-sm font-medium">
              Concluir com prova: foto do antes e do depois
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <input
                  ref={beforeInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) =>
                    void handlePhoto(e.target.files?.[0], setPhotoBefore)
                  }
                />
                <button
                  type="button"
                  onClick={() => beforeInputRef.current?.click()}
                  className="flex w-full flex-col items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white px-2 py-3 text-sm text-slate-600 hover:border-violet-400"
                >
                  <ImagePlus className="h-5 w-5" aria-hidden />
                  {photoBefore ? 'Trocar foto do antes' : 'Foto do antes'}
                </button>
                {photoBefore && (
                  <img
                    src={photoBefore}
                    alt="Antes"
                    className="mt-2 h-20 w-full rounded-lg object-cover"
                  />
                )}
              </div>
              <div>
                <input
                  ref={afterInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) =>
                    void handlePhoto(e.target.files?.[0], setPhotoAfter)
                  }
                />
                <button
                  type="button"
                  onClick={() => afterInputRef.current?.click()}
                  className="flex w-full flex-col items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white px-2 py-3 text-sm text-slate-600 hover:border-violet-400"
                >
                  <Camera className="h-5 w-5" aria-hidden />
                  {photoAfter ? 'Trocar foto do depois' : 'Foto do depois'}
                </button>
                {photoAfter && (
                  <img
                    src={photoAfter}
                    alt="Depois"
                    className="mt-2 h-20 w-full rounded-lg object-cover"
                  />
                )}
              </div>
            </div>
            {photoError && (
              <p className="text-sm text-rose-700">{photoError}</p>
            )}
            <button
              type="button"
              onClick={handleComplete}
              disabled={!photoBefore || !photoAfter}
              className="w-full rounded-full bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-40 sm:w-auto"
            >
              Enviar para aprovação
            </button>
          </div>
        )}

        {task.status === 'awaiting_approval' && (
          <div>
            {canReview ? (
              <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-medium text-amber-900">
                  Você financiou esta tarefa. Confira as fotos e aprove para
                  pagar na devnet: 90% para {assignee?.name ?? 'o executor'} e
                  10% para o pote da casa.
                </p>
                {payoutError && (
                  <p className="flex items-start gap-1.5 rounded-lg bg-white px-3 py-2 text-sm text-rose-700">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    {payoutError}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onApprove(task)}
                    disabled={payoutBusy}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {payoutBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <Check className="h-4 w-4" aria-hidden />
                    )}
                    {payoutBusy ? 'Pagando na devnet…' : 'Aprovar e pagar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReject((v) => !v)}
                    disabled={payoutBusy}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-white px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <X className="h-4 w-4" aria-hidden />
                    Rejeitar entrega
                  </button>
                </div>
                {showReject && (
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-slate-700">
                      Motivo da rejeição
                      <textarea
                        value={rejectNote}
                        onChange={(e) => setRejectNote(e.target.value)}
                        rows={2}
                        placeholder="Ex.: o quarto ainda está bagunçado, refaz a cama e tira outra foto."
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        onReject(task, rejectNote);
                        setShowReject(false);
                        setRejectNote('');
                      }}
                      disabled={!rejectNote.trim()}
                      className="rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-40"
                    >
                      Confirmar rejeição
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Aguardando aprovação de {funder?.name ?? 'quem financiou'} — só
                essa pessoa pode aprovar e pagar.
              </p>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
