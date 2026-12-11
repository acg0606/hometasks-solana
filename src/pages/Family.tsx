// Página da família: cadastro de membros com foto e carteira temporária
// de devnet, lista de membros com saldo e ações da carteira.
// Devnet apenas — as carteiras são temporárias e vivem só no navegador.

import { useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  Camera,
  Check,
  Copy,
  Dices,
  Download,
  ImagePlus,
  KeyRound,
  RotateCcw,
} from 'lucide-react';
import type { Member, MemberRole } from '../types';
import { ROLE_LABELS } from '../types';
import { STORAGE_KEY, useStore } from '../store';
import MemberCard from '../components/MemberCard';
import { AvatarCreator } from '../components/AvatarCreator';
import { randomTraits, type AvatarTraits } from '../lib/avatar';

const MAX_PHOTO_PX = 256;
const MAX_PHOTO_BYTES = 500 * 1024;

const CREATABLE_ROLES: MemberRole[] = ['pai', 'mae', 'filha', 'filho', 'outro'];

/** Reduz a foto para no máximo 256px e devolve um data URL JPEG. */
function downscalePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a foto.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
      img.onload = () => {
        const scale = Math.min(
          1,
          MAX_PHOTO_PX / Math.max(img.width, img.height),
        );
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível processar a foto.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function FamilyPage() {
  const members = useStore((s) => s.members);
  const tasks = useStore((s) => s.tasks);
  const addMember = useStore((s) => s.addMember);
  const resetAll = useStore((s) => s.resetAll);
  const seedDemoFamily = useStore((s) => s.seedDemoFamily);

  const [name, setName] = useState('');
  const [role, setRole] = useState<MemberRole>('filha');
  const [avatarTraits, setAvatarTraits] = useState<AvatarTraits>(() =>
    randomTraits(Math.floor(Math.random() * 1_000_000_000)),
  );
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>();
  const [photoWarning, setPhotoWarning] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [justCreated, setJustCreated] = useState<Member | null>(null);
  const [secretCopied, setSecretCopied] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const approverIds = new Set(tasks.map((t) => t.funderId));
  const earnedByMember = (memberId: string): number =>
    tasks
      .filter((t) => t.status === 'completed' && t.assigneeId === memberId)
      .reduce((sum, t) => sum + t.rewardUSDC * 0.9, 0);

  const handlePhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setPhotoWarning(
      file.size > MAX_PHOTO_BYTES
        ? 'Foto maior que 500 KB — ela será reduzida para caber no armazenamento local.'
        : null,
    );
    try {
      setPhotoDataUrl(await downscalePhoto(file));
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Não foi possível usar essa foto.',
      );
      setPhotoDataUrl(undefined);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Dê um nome ao membro da família.');
      return;
    }
    setFormError(null);
    const member = addMember({
      name: trimmed,
      role,
      photoDataUrl,
      avatarTraits,
    });
    setJustCreated(member);
    setName('');
    setRole('filha');
    setAvatarTraits(
      randomTraits(Math.floor(Math.random() * 1_000_000_000)),
    );
    setPhotoDataUrl(undefined);
    setPhotoWarning(null);
  };

  const handleReset = () => {
    if (
      window.confirm(
        'Repor a demonstração e apagar tudo?\n\nTodos os membros, carteiras temporárias, tarefas e saldos serão apagados deste navegador. Essa ação não pode ser desfeita.',
      )
    ) {
      resetAll();
      localStorage.removeItem(STORAGE_KEY);
      setJustCreated(null);
    }
  };

  const copySecret = async () => {
    if (!justCreated?.walletSecretKeyBase58) return;
    try {
      await navigator.clipboard.writeText(justCreated.walletSecretKeyBase58);
      setSecretCopied(true);
      window.setTimeout(() => setSecretCopied(false), 2000);
    } catch {
      // Sem acesso à área de transferência: use o download .txt abaixo.
    }
  };

  const downloadSecret = () => {
    if (!justCreated?.walletSecretKeyBase58) return;
    const blob = new Blob(
      [
        `HomeTasks Solana — carteira temporária (DEVNET APENAS)\n`,
        `Membro: ${justCreated.name}\n`,
        `Chave pública: ${justCreated.walletPublicKey}\n`,
        `Chave privada (base58): ${justCreated.walletSecretKeyBase58}\n`,
        `\nNunca compartilhe esta chave. Ela só vale na devnet e não tem valor real.\n`,
      ],
      { type: 'text/plain' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `carteira-devnet-${justCreated.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Família</h1>
        <p className="mt-1 text-slate-600">
          Quem mora na casa, com foto, nível e a carteira temporária de cada
          um na Solana Devnet. Quem financia uma tarefa é quem aprova a
          conclusão dela — e quem faz recebe 90% da recompensa.
        </p>
      </div>

      {/* Aviso único da chave privada do membro recém-criado */}
      {justCreated && (
        <section
          aria-live="polite"
          className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4"
        >
          <h2 className="flex items-center gap-2 text-base font-bold text-amber-900">
            <KeyRound className="h-5 w-5" aria-hidden />
            {justCreated.name} entrou para a família — guarde a chave privada
          </h2>
          <p className="mt-1 text-sm text-amber-900">
            Uma carteira temporária de devnet foi criada para{' '}
            {justCreated.name}. A chave privada abaixo aparece{' '}
            <strong>só agora</strong>: ela fica guardada apenas neste
            navegador, neste aparelho, para a demonstração. Se apagar os dados
            do navegador sem guardá-la, a carteira se perde para sempre. Não
            compartilhe com ninguém — e nunca use esta chave na rede
            principal (mainnet).
          </p>
          <p className="mt-2 text-sm">
            <span className="font-medium text-amber-900">Endereço: </span>
            <span className="font-mono break-all text-amber-900">
              {justCreated.walletPublicKey}
            </span>
          </p>
          {justCreated.walletSecretKeyBase58 && (
            <p className="mt-1 rounded-md bg-white/70 p-2 font-mono text-sm break-all text-amber-950">
              {justCreated.walletSecretKeyBase58}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void copySecret()}
              className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-600"
            >
              {secretCopied ? (
                <Check className="h-4 w-4" aria-hidden />
              ) : (
                <Copy className="h-4 w-4" aria-hidden />
              )}
              {secretCopied ? 'Copiada!' : 'Copiar chave privada'}
            </button>
            <button
              type="button"
              onClick={downloadSecret}
              className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-white px-3 py-1.5 text-sm font-semibold text-amber-800 hover:bg-amber-100"
            >
              <Download className="h-4 w-4" aria-hidden />
              Baixar chave (.txt)
            </button>
            <button
              type="button"
              onClick={() => setJustCreated(null)}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium text-amber-800 underline hover:text-amber-950"
            >
              Já guardei a chave
            </button>
          </div>
        </section>
      )}

      {/* Formulário de novo membro */}
      <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
        <h2 className="text-lg font-bold">Criar personagem</h2>
        <p className="mt-1 text-sm text-slate-500">
          Cada membro ganha um personagem com avatar próprio — gere um
          aleatório ou monte o seu. A foto é opcional: com foto, ela aparece
          no lugar do avatar.
        </p>
        <form onSubmit={handleSubmit} className="mt-3 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="member-name"
                className="block text-sm font-medium text-slate-700"
              >
                Nome
              </label>
              <input
                id="member-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Ana"
                maxLength={40}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="member-role"
                className="block text-sm font-medium text-slate-700"
              >
                Papel na família
              </label>
              <select
                id="member-role"
                value={role}
                onChange={(e) => setRole(e.target.value as MemberRole)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              >
                {CREATABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <AvatarCreator traits={avatarTraits} onChange={setAvatarTraits} />

          <div>
            <span className="block text-sm font-medium text-slate-700">
              Foto do personagem (opcional — substitui o avatar)
            </span>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              {photoDataUrl && (
                <img
                  src={photoDataUrl}
                  alt="Pré-visualização da foto"
                  className="h-14 w-14 rounded-full object-cover"
                />
              )}
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <ImagePlus className="h-4 w-4" aria-hidden />
                Escolher foto
              </button>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <Camera className="h-4 w-4" aria-hidden />
                Tirar foto
              </button>
              {photoDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoDataUrl(undefined);
                    setPhotoWarning(null);
                  }}
                  className="text-sm font-medium text-slate-500 underline hover:text-slate-800"
                >
                  Remover foto
                </button>
              )}
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handlePhoto(e)}
                className="hidden"
                aria-label="Escolher foto da galeria"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => void handlePhoto(e)}
                className="hidden"
                aria-label="Tirar foto com a câmera"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              A foto fica guardada só neste navegador e é reduzida para no
              máximo 256 px.
            </p>
            {photoWarning && (
              <p className="mt-1 text-xs text-amber-700">{photoWarning}</p>
            )}
            {photoError && (
              <p className="mt-1 text-xs text-red-600">{photoError}</p>
            )}
          </div>

          {formError && <p className="text-sm text-red-600">{formError}</p>}

          <button
            type="submit"
            className="rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:from-violet-700 hover:to-fuchsia-700"
          >
            Criar personagem e carteira
          </button>
          <p className="text-xs text-slate-500">
            Ao adicionar, uma carteira temporária de devnet é gerada na hora
            para o novo membro — sem custo e sem dinheiro real.
          </p>
        </form>
      </section>

      {/* Lista de membros */}
      {members.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-violet-300 bg-gradient-to-br from-violet-50 to-fuchsia-50 p-6 text-center">
          <Dices
            className="mx-auto h-10 w-10 text-violet-400"
            aria-hidden
          />
          <p className="mt-2 text-lg font-bold">Crie seu personagem!</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            Nenhum herói na casa ainda. Monte um avatar acima — ou carregue
            a família de exemplo e veja o jogo começar.
          </p>
          <button
            type="button"
            onClick={seedDemoFamily}
            className="mt-4 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:from-violet-700 hover:to-fuchsia-700"
          >
            Carregar família de exemplo
          </button>
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {members.map((member) => (
              <MemberCard
                key={member.id}
                member={member}
                earnedUSDC={earnedByMember(member.id)}
                isApprover={approverIds.has(member.id)}
              />
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-full border border-red-300 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden />
              Repor demo (apagar tudo)
            </button>
          </div>
        </>
      )}
    </div>
  );
}
