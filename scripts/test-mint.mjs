// Teste manual de mint real na devnet (não faz parte do bundle do app).
// Uso:
//   node scripts/test-mint.mjs                 # gera carteira, tenta airdrop e cunha
//   FUNDED_SECRET_KEY=<base58> node scripts/test-mint.mjs   # usa carteira já com SOL
//   node scripts/test-mint.mjs --simulate      # só monta+assina+simula (sem SOL, sem enviar)
// Nada aqui é simulado no sentido de inventado: o modo --simulate executa a
// simulação real contra o RPC da devnet; o modo normal envia a transação.
import { createUmi } from '@metaplex-foundation/umi-bundle-defaults';
import {
  createNft,
  fetchMetadata,
  findMetadataPda,
  mplTokenMetadata,
} from '@metaplex-foundation/mpl-token-metadata';
import {
  base58,
  generateSigner,
  keypairIdentity,
  percentAmount,
  sol,
} from '@metaplex-foundation/umi';

const RPC = 'https://api.devnet.solana.com';
const SIMULATE_ONLY = process.argv.includes('--simulate');

// URI dos metadados: arquivo JSON estático servido pelo app
// (public/nft/character.json). NÃO usar `data:` URI embutida: o programa
// Metaplex Token Metadata rejeita URIs com mais de 200 caracteres
// (`UriTooLong`, erro 0xd) — o JSON base64 tinha 461 caracteres e o mint
// ao vivo falhou assim em 9 Dec 2026. O nome on-chain continua sendo o
// de teste abaixo (limite de 32 caracteres).
const uri = 'https://acg0606.github.io/hometasks-solana/nft/character.json';
console.log('URI length:', uri.length, 'chars (limite on-chain: 200)');

const umi = createUmi(RPC).use(mplTokenMetadata());

let payer;
if (process.env.FUNDED_SECRET_KEY) {
  // base58 -> bytes (decodificação mínima, sem depender de lib externa)
  const ALPHABET =
    '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let num = 0n;
  for (const ch of process.env.FUNDED_SECRET_KEY) {
    num = num * 58n + BigInt(ALPHABET.indexOf(ch));
  }
  const bytes = [];
  while (num > 0n) {
    bytes.unshift(Number(num & 0xffn));
    num >>= 8n;
  }
  payer = umi.eddsa.createKeypairFromSecretKey(new Uint8Array(bytes));
  console.log('Usando carteira financiada:', payer.publicKey.toString());
} else {
  payer = generateSigner(umi);
  console.log('Carteira nova (sem SOL):', payer.publicKey.toString());
  console.log(
    'Para financiar: peça 1 SOL de teste em https://faucet.solana.com para este endereço,',
  );
  console.log('depois rode com FUNDED_SECRET_KEY=<chave secreta base58>.');
}
umi.use(keypairIdentity(payer));

if (!process.env.FUNDED_SECRET_KEY && !SIMULATE_ONLY) {
  try {
    const airdropSig = await umi.rpc.airdrop(payer.publicKey, sol(1));
    console.log('Airdrop sig:', airdropSig);
    await umi.rpc.confirmTransaction(airdropSig, {
      commitment: 'confirmed',
    });
  } catch (err) {
    console.log('Airdrop falhou (esperado: o faucet do RPC está fechado):');
    console.log(' ', String(err).split('\n')[0]);
    console.log('Sem SOL não dá para enviar a transação. Rode --simulate');
    console.log('para validar a construção, ou financie a carteira acima.');
    process.exit(2);
  }
}

const balance = await umi.rpc.getBalance(payer.publicKey);
console.log('Saldo:', Number(balance.basisPoints) / 1e9, 'SOL');

const mint = generateSigner(umi);
console.log('Mint (novo):', mint.publicKey.toString());

const builder = createNft(umi, {
  mint,
  name: 'Teste Personagem HomeTasks',
  symbol: 'HTCHAR',
  uri,
  sellerFeeBasisPoints: percentAmount(0),
  tokenOwner: payer.publicKey,
});

if (SIMULATE_ONLY) {
  const signedTx = await builder.buildAndSign(umi);
  const { getTransactionSerializer } = await import(
    '@metaplex-foundation/umi'
  );
  const serialized = getTransactionSerializer().serialize(signedTx);
  console.log('Transação montada e assinada localmente.');
  console.log('Tamanho serializado:', serialized.length, 'bytes (limite 1232)');
  const sim = await umi.rpc.simulateTransaction(signedTx, {
    commitment: 'processed',
  });
  console.log('Simulação devnet:', JSON.stringify(sim, null, 2).slice(0, 2000));
  process.exit(0);
}

const result = await builder.sendAndConfirm(umi);
// A assinatura do Umi é um Uint8Array; codificar em base58 (String(...)
// dela viraria uma lista de bytes, inútil como link do Solscan).
const signatureBase58 = base58.deserialize(result.signature)[0];
console.log('sendAndConfirm result:', JSON.stringify({ ...result, signature: signatureBase58 }));
console.log('Mint:', mint.publicKey.toString());
console.log('Signature:', signatureBase58);
console.log(
  'Solscan tx:',
  `https://solscan.io/tx/${signatureBase58}?cluster=devnet`,
);
console.log(
  'Solscan token:',
  `https://solscan.io/token/${mint.publicKey.toString()}?cluster=devnet`,
);

const [metadataPda] = findMetadataPda(umi, { mint: mint.publicKey });
const meta = await fetchMetadata(umi, metadataPda);
console.log('Metadata on-chain:', JSON.stringify(meta, null, 2));
