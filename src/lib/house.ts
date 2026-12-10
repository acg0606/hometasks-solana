// Quem recebe os 10% de cada pagamento (o "pote da casa") — fonte única
// da verdade para o app inteiro.
//
// Regra: se a família tem um membro com papel 'casa' ("Pote da casa"),
// os 10% vão para a carteira temporária DESSE membro. Sem membro 'casa',
// vão para a carteira dedicada da casa guardada no localStorage
// (hometasks-solana-house-wallet, lib/demoToken.ts).
//
// Por que isso existe: o pagamento (lib/payout.ts) já preferia o membro
// 'casa', mas a página do Pote mostrava sempre a carteira dedicada —
// endereços diferentes, saldo "na cadeia" errado. Agora os dois lados
// leem daqui, e a interface mostra qual dos dois está recebendo.

import { PublicKey } from '@solana/web3.js';
import { useStore } from '../store';
import {
  getDemoTokenBalance,
  getHouseWalletPublicKey,
} from './demoToken';
import { getConnection } from './solana';

export interface HouseRecipient {
  publicKey: PublicKey;
  /** 'member' = membro 'casa' da família; 'wallet' = carteira dedicada. */
  source: 'member' | 'wallet';
  /** Id do membro 'casa', quando a origem é um membro. */
  memberId?: string;
  /** Nome exibido na interface. */
  displayName: string;
}

/** Carteira que recebe os 10% de cada pagamento. */
export function getHouseRecipient(): HouseRecipient {
  const houseMember = useStore
    .getState()
    .members.find((m) => m.role === 'casa');
  if (houseMember) {
    return {
      publicKey: new PublicKey(houseMember.walletPublicKey),
      source: 'member',
      memberId: houseMember.id,
      displayName: `${houseMember.name} (membro da família)`,
    };
  }
  return {
    publicKey: getHouseWalletPublicKey(),
    source: 'wallet',
    displayName: 'Carteira dedicada da casa',
  };
}

/** Saldo HTUSD na cadeia da carteira que recebe os 10% (0 se sem mint). */
export async function getHouseRecipientBalance(): Promise<number> {
  const recipient = getHouseRecipient();
  return getDemoTokenBalance(getConnection(), recipient.publicKey);
}
