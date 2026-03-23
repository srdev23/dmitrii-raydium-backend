import {
  ApiPoolInfoV4,
  LIQUIDITY_STATE_LAYOUT_V4,
  Liquidity,
  MARKET_STATE_LAYOUT_V3,
  Market,
  SPL_MINT_LAYOUT,
} from "@raydium-io/raydium-sdk";
import { PublicKey } from "@solana/web3.js";
import logger from "../../../logs/logger";
import { connection } from "../../../config";
import { DBPoolInfo } from "../../../models/poolInfo.model";
import { RAYDIUM_KEY } from "../../sniper/sniperService";
import { WSOL } from "../../../utils/constants";

const MAX_RETRIES = 100;
const RETRY_DELAY = 1000; // 1 second

async function getAccountWithRetry(pubkey: PublicKey) {
  const now = Date.now();
  for (let i = 0; i < MAX_RETRIES; i++) {
    const account = await connection.getAccountInfo(pubkey);
    if (account) {
      console.log(`getAccountWithRetry: ${pubkey.toBase58()} in ${Date.now() - now}ms`);
      return account;
    }
    if (i < MAX_RETRIES - 1) {
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY));
    }
  }
  return null;
}

export async function formatAmmKeysByIdByTxHash(id: string, txHash:string, decimals:number): Promise<ApiPoolInfoV4 | null> {
  try {
    // find data on db and return
    let poolInfo = await DBPoolInfo.findOne({ id });
    if (poolInfo) {
      const poolInfoObject = poolInfo.toObject();
      return {
        ...poolInfoObject,
        version: 4 as const
      } as ApiPoolInfoV4;
    }
    // not found on db
    const txn = await connection.getParsedTransaction(
      txHash,
      { maxSupportedTransactionVersion: 0, commitment: "confirmed" },
    );
    //@ts-ignore
    const txInstructions = (txn?.transaction.message.instructions).find((ix) => ix.programId.toBase58() === RAYDIUM_KEY).accounts as PublicKey[];
    if(!txInstructions)
      return null;
    const marketId = txInstructions[16];
    const lpMint = txInstructions[7];

    // const [marketAccount, lpDecimals] = await Promise.all([
    //   getAccountWithRetry(marketId),
    //   getMint(connection, lpMint).then(mint => mint.decimals)
    // ]);
    
    // if (marketAccount === null) {
    //   throw Error("[ formatAmmKeysById ] get market info error after 3 retries");
    // }
    // const marketInfo = MARKET_STATE_LAYOUT_V3.decode(marketAccount.data);
    const start_t = Date.now();
    const [marketAccount] = await Promise.all([
    // const [marketAccount, lpMintAccount] = await Promise.all([
      getAccountWithRetry(marketId),
      // getAccountWithRetry(lpMint)
    ]);

    console.log("[ getAccountWithRetry done: ]", Date.now() - start_t);
    
    if (marketAccount === null) throw Error("[ formatAmmKeysById ] get market info error");
    // if (lpMintAccount === null) throw Error("[ formatAmmKeysById ] get lp mint info error");
    
    
    const marketInfo = MARKET_STATE_LAYOUT_V3.decode(marketAccount.data);
    // const lpMintInfo = SPL_MINT_LAYOUT.decode(lpMintAccount.data);
  
    const baseMint = txInstructions[8].toString();
    const quoteMint = txInstructions[9].toString();
  
    const baseDecimals = baseMint === WSOL ? 9 : decimals;
    const quoteDecimals = quoteMint === WSOL ? 9 : decimals;
    const version = 4;
  
    const rlt:ApiPoolInfoV4 = {
      id,
      baseMint: baseMint,
      quoteMint: quoteMint,
      lpMint: lpMint.toString(),
      baseDecimals: baseDecimals,
      quoteDecimals: quoteDecimals,
      // lpDecimals: lpMintInfo.decimals,
      lpDecimals: 9,
      version: version,
      programId: RAYDIUM_KEY,
      authority: txInstructions[5].toString(),
      openOrders: txInstructions[6].toString(),
      targetOrders: txInstructions[12].toString(),
      baseVault: txInstructions[10].toString(),
      quoteVault: txInstructions[11].toString(),
      withdrawQueue: '11111111111111111111111111111111',
      lpVault: '11111111111111111111111111111111',
      marketVersion: 3,
      marketProgramId: txInstructions[15].toString(),
      marketId: txInstructions[16].toString(),
      marketAuthority: Market.getAssociatedAuthority({
        programId: txInstructions[15],
        marketId: txInstructions[16],
      }).publicKey.toString(),
      marketBaseVault: marketInfo.baseVault.toString(),
      marketQuoteVault: marketInfo.quoteVault.toString(),
      marketBids: marketInfo.bids.toString(),
      marketAsks: marketInfo.asks.toString(),
      marketEventQueue: marketInfo.eventQueue.toString(),
      lookupTableAccount: '11111111111111111111111111111111',
    };
    await DBPoolInfo.findOneAndUpdate(
      { id },
      rlt,
      { upsert: true, new: true }
    );
    return rlt;
  } catch (error) {
    logger.error("[ formatAmmKeysById ] " + error);
    return null;
  }
}

export async function formatAmmKeysByAccounts(accounts: PublicKey[], decimals: number) {
  const marketId = accounts[16];
    const lpMint = accounts[7];
    const poolId = accounts[4]; // this is pool id


    // const [marketAccount, lpDecimals] = await Promise.all([
    //   getAccountWithRetry(marketId),
    //   getMint(connection, lpMint).then(mint => mint.decimals)
    // ]);
    
    // if (marketAccount === null) {
    //   throw Error("[ formatAmmKeysById ] get market info error after 3 retries");
    // }
    // const marketInfo = MARKET_STATE_LAYOUT_V3.decode(marketAccount.data);
    const start_t = Date.now();
    const [marketAccount] = await Promise.all([
    // const [marketAccount, lpMintAccount] = await Promise.all([
      getAccountWithRetry(marketId),
      // getAccountWithRetry(lpMint)
    ]);

    console.log("[ getAccountWithRetry done: ]", Date.now() - start_t);
    
    if (marketAccount === null) throw Error("[ formatAmmKeysById ] get market info error");
    // if (lpMintAccount === null) throw Error("[ formatAmmKeysById ] get lp mint info error");
    
    
    const marketInfo = MARKET_STATE_LAYOUT_V3.decode(marketAccount.data);
    // const lpMintInfo = SPL_MINT_LAYOUT.decode(lpMintAccount.data);
  
    const baseMint = accounts[8].toString();
    const quoteMint = accounts[9].toString();
  
    const baseDecimals = baseMint === WSOL ? 9 : decimals;
    const quoteDecimals = quoteMint === WSOL ? 9 : decimals;
    const version = 4;
    const id = poolId.toBase58();
  
    const rlt:ApiPoolInfoV4 = {
      id,
      baseMint: baseMint,
      quoteMint: quoteMint,
      lpMint: lpMint.toString(),
      baseDecimals: baseDecimals,
      quoteDecimals: quoteDecimals,
      // lpDecimals: lpMintInfo.decimals,
      lpDecimals: 9,
      version: version,
      programId: RAYDIUM_KEY,
      authority: accounts[5].toString(),
      openOrders: accounts[6].toString(),
      targetOrders: accounts[12].toString(),
      baseVault: accounts[10].toString(),
      quoteVault: accounts[11].toString(),
      withdrawQueue: '11111111111111111111111111111111',
      lpVault: '11111111111111111111111111111111',
      marketVersion: 3,
      marketProgramId: accounts[15].toString(),
      marketId: accounts[16].toString(),
      marketAuthority: Market.getAssociatedAuthority({
        programId: accounts[15],
        marketId: accounts[16],
      }).publicKey.toString(),
      marketBaseVault: marketInfo.baseVault.toString(),
      marketQuoteVault: marketInfo.quoteVault.toString(),
      marketBids: marketInfo.bids.toString(),
      marketAsks: marketInfo.asks.toString(),
      marketEventQueue: marketInfo.eventQueue.toString(),
      lookupTableAccount: '11111111111111111111111111111111',
    };
    await DBPoolInfo.findOneAndUpdate(
      { id },
      rlt,
      { upsert: true, new: true }
    );
    return rlt;
}

export async function formatAmmKeysById(id: string): Promise<ApiPoolInfoV4> {

  let poolInfo = await DBPoolInfo.findOne({ id });
  if (poolInfo) {
    const poolInfoObject = poolInfo.toObject();
    return {
      ...poolInfoObject,
      version: 4 as const
    } as ApiPoolInfoV4;
  }

  const account = await connection.getAccountInfo(new PublicKey(id));
  if (account === null) throw ("[ formatAmmKeysById ] get id info error ");
  const info = LIQUIDITY_STATE_LAYOUT_V4.decode(account.data);

  const marketId = info.marketId;
  const marketAccount = await connection.getAccountInfo(marketId);
  if (marketAccount === null) throw Error("[ formatAmmKeysById ] get market info error");
  const marketInfo = MARKET_STATE_LAYOUT_V3.decode(marketAccount.data);

  const lpMint = info.lpMint;
  const lpMintAccount = await connection.getAccountInfo(lpMint);
  if (lpMintAccount === null) throw Error("[ formatAmmKeysById ] get lp mint info error");
  const lpMintInfo = SPL_MINT_LAYOUT.decode(lpMintAccount.data);
  return {
    id,
    baseMint: info.baseMint.toString(),
    quoteMint: info.quoteMint.toString(),
    lpMint: info.lpMint.toString(),
    baseDecimals: info.baseDecimal.toNumber(),
    quoteDecimals: info.quoteDecimal.toNumber(),
    lpDecimals: lpMintInfo.decimals,
    version: 4,
    programId: account.owner.toString(),
    authority: Liquidity.getAssociatedAuthority({
      programId: account.owner,
    }).publicKey.toString(),
    openOrders: info.openOrders.toString(),
    targetOrders: info.targetOrders.toString(),
    baseVault: info.baseVault.toString(),
    quoteVault: info.quoteVault.toString(),
    withdrawQueue: info.withdrawQueue.toString(),
    lpVault: info.lpVault.toString(),
    marketVersion: 3,
    marketProgramId: info.marketProgramId.toString(),
    marketId: info.marketId.toString(),
    marketAuthority: Market.getAssociatedAuthority({
      programId: info.marketProgramId,
      marketId: info.marketId,
    }).publicKey.toString(),
    marketBaseVault: marketInfo.baseVault.toString(),
    marketQuoteVault: marketInfo.quoteVault.toString(),
    marketBids: marketInfo.bids.toString(),
    marketAsks: marketInfo.asks.toString(),
    marketEventQueue: marketInfo.eventQueue.toString(),
    lookupTableAccount: PublicKey.default.toString(),
  };
}
