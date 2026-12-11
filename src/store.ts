// Estado global do app (Zustand + persistência em localStorage).
// Sem backend: tudo vive no navegador. Nada é semeado automaticamente —
// a família de demonstração só aparece quando `seedDemoFamily()` é chamada
// (por exemplo, por um botão "Carregar família de exemplo" na tela inicial).

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AppState, HistoryEntry, Member, Pot, PotEvent, PriceCache, Task, VaultPosition, VaultProposal } from './types';
import { generateDemoWallet } from './lib/solana';
import { FALLBACK_PRICES } from './lib/prices';
import { randomTraits } from './lib/avatar';

export const STORAGE_KEY = 'hometasks-solana-v1';

export const EMPTY_POT: Pot = { balanceUSDC: 0, houseBalanceUSDC: 0 };

export const EMPTY_PRICES: PriceCache = { ...FALLBACK_PRICES };

interface Store extends AppState {
  // Membros
  addMember: (member: Omit<Member, 'id' | 'walletPublicKey' | 'xp' | 'level' | 'streak'>) => Member;
  updateMember: (id: string, patch: Partial<Member>) => void;
  removeMember: (id: string) => void;
  // Tarefas
  addTask: (task: Omit<Task, 'id' | 'status'>) => Task;
  updateTask: (id: string, patch: Partial<Task>) => void;
  removeTask: (id: string) => void;
  // Pote
  setPot: (pot: Pot) => void;
  addPotEvent: (event: Omit<PotEvent, 'id' | 'createdAt'>) => void;
  // Histórico de tarefas
  addHistoryEntry: (entry: Omit<HistoryEntry, 'id' | 'createdAt'>) => HistoryEntry;
  // Cofre da Casa
  addVaultProposal: (proposal: VaultProposal) => void;
  updateVaultProposal: (id: string, patch: Partial<VaultProposal>) => void;
  addVaultPosition: (position: VaultPosition) => void;
  // Preços
  setPrices: (prices: PriceCache) => void;
  // Utilidades
  resetAll: () => void;
  seedDemoFamily: () => void;
}

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const initialState: AppState = {
  members: [],
  tasks: [],
  pot: { ...EMPTY_POT },
  potEvents: [],
  prices: { ...EMPTY_PRICES },
  history: [],
  vaultProposals: [],
  vaultPositions: [],
};

export const useStore = create<Store>()(
  persist(
    (set) => ({
      ...initialState,

      addMember: (input) => {
        const wallet = generateDemoWallet();
        const member: Member = {
          id: uid(),
          xp: 0,
          level: 1,
          streak: 0,
          walletPublicKey: wallet.publicKey,
          walletSecretKeyBase58: wallet.secretKeyBase58,
          ...input,
        };
        set((s) => ({ members: [...s.members, member] }));
        return member;
      },

      updateMember: (id, patch) =>
        set((s) => ({
          members: s.members.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        })),

      removeMember: (id) =>
        set((s) => ({ members: s.members.filter((m) => m.id !== id) })),

      addTask: (input) => {
        const task: Task = { id: uid(), status: 'pending', ...input };
        set((s) => ({ tasks: [...s.tasks, task] }));
        return task;
      },

      updateTask: (id, patch) =>
        set((s) => ({
          tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        })),

      removeTask: (id) =>
        set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),

      setPot: (pot) => set({ pot }),

      addPotEvent: (input) =>
        set((s) => ({
          potEvents: [
            {
              id: uid(),
              createdAt: new Date().toISOString(),
              ...input,
            },
            ...s.potEvents,
          ].slice(0, 100),
        })),

      addHistoryEntry: (input) => {
        const entry: HistoryEntry = {
          id: uid(),
          createdAt: new Date().toISOString(),
          ...input,
        };
        set((s) => ({
          history: [entry, ...s.history].slice(0, 200),
        }));
        return entry;
      },

      setPrices: (prices) => set({ prices }),

      addVaultProposal: (proposal) =>
        set((s) => ({
          vaultProposals: [proposal, ...s.vaultProposals].slice(0, 100),
        })),

      updateVaultProposal: (id, patch) =>
        set((s) => ({
          vaultProposals: s.vaultProposals.map((p) =>
            p.id === id ? { ...p, ...patch } : p,
          ),
        })),

      addVaultPosition: (position) =>
        set((s) => ({
          vaultPositions: [position, ...s.vaultPositions].slice(0, 100),
        })),

      resetAll: () => set({ ...initialState }),

      // Idempotente: se a família de exemplo já existe, não duplica
      // nem regenera as carteiras (a chave privada antiga seria perdida).
      seedDemoFamily: () => {
        const { members: existingMembers } = useStore.getState();
        if (existingMembers.some((m) => m.id.startsWith('demo-'))) return;

        const mae = generateDemoWallet();
        const pai = generateDemoWallet();
        const filha = generateDemoWallet();
        const filho = generateDemoWallet();
        const casa = generateDemoWallet();
        const members: Member[] = [
          { id: 'demo-mae', name: 'Mãe', role: 'mae', walletPublicKey: mae.publicKey, walletSecretKeyBase58: mae.secretKeyBase58, xp: 120, level: 2, streak: 5, avatarTraits: randomTraits(11) },
          { id: 'demo-pai', name: 'Pai André', role: 'pai', walletPublicKey: pai.publicKey, walletSecretKeyBase58: pai.secretKeyBase58, xp: 80, level: 2, streak: 3, avatarTraits: randomTraits(23) },
          { id: 'demo-filha', name: 'Filha', role: 'filha', walletPublicKey: filha.publicKey, walletSecretKeyBase58: filha.secretKeyBase58, xp: 240, level: 3, streak: 7, avatarTraits: randomTraits(37) },
          { id: 'demo-filho', name: 'Filho', role: 'filho', walletPublicKey: filho.publicKey, walletSecretKeyBase58: filho.secretKeyBase58, xp: 45, level: 1, streak: 2, avatarTraits: randomTraits(51) },
          // Membro "casa": representa o pote da casa (os 10% de cada pagamento).
          { id: 'demo-casa', name: 'Pote da casa', role: 'casa', walletPublicKey: casa.publicKey, walletSecretKeyBase58: casa.secretKeyBase58, xp: 0, level: 1, streak: 0, avatarTraits: randomTraits(77) },
        ];
        const tasks: Task[] = [
          {
            id: 'demo-t1', title: 'Lavar a louça', description: 'Lavar, secar e guardar a louça do almoço.',
            category: 'cozinha', dueDate: '2026-12-10', rewardBRL: 10, rewardUSDC: 1.83,
            funderId: 'demo-mae', status: 'pending',
          },
          {
            id: 'demo-t2', title: 'Passear com o cachorro', description: 'Passeio de 30 minutos no quarteirão.',
            category: 'pets', dueDate: '2026-12-10', rewardBRL: 15, rewardUSDC: 2.75,
            funderId: 'demo-pai', assigneeId: 'demo-filha', status: 'claimed',
          },
          {
            id: 'demo-t3', title: 'Arrumar o quarto', description: 'Cama feita, roupas no armário e chão limpo.',
            category: 'limpeza', dueDate: '2026-12-11', rewardBRL: 12, rewardUSDC: 2.2,
            funderId: 'demo-mae', assigneeId: 'demo-filho', status: 'awaiting_approval',
          },
        ];
        // Mescla com o que já existe: nunca apaga membros/tarefas criados
        // pelo usuário. O pote de exemplo começa zerado de propósito:
        // o saldo exibido no app precisa existir de verdade na devnet
        // (o pagamento confere o saldo na cadeia antes de transferir),
        // então semear "50 HTUSD" aqui seria um saldo falso que o
        // pagamento recusaria. O primeiro depósito cria o token e o saldo.
        const hadMembers = existingMembers.length > 0;
        set((s) => ({
          members: [...s.members, ...members],
          tasks: [...s.tasks, ...tasks],
          pot: hadMembers ? s.pot : { balanceUSDC: 0, houseBalanceUSDC: 0 },
          // Os preços NÃO são zerados aqui: semear a família não deve
          // apagar a cotação ao vivo que o ticker já buscou (antes, o
          // botão "Carregar família de exemplo" devolvia o ticker ao
          // fallback por até 60 s, até o próximo refresh).
        }));
      },
    }),
    { name: STORAGE_KEY },
  ),
);
