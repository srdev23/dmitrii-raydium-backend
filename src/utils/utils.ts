import {
  LAMPORTS_PER_SOL,
  ParsedAccountData,
  PublicKey,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  jsonInfo2PoolKeys,
  Liquidity,
  LIQUIDITY_STATE_LAYOUT_V4,
  LiquidityPoolInfo,
  LiquidityPoolKeys,
  MAINNET_PROGRAM_ID,
  Percent,
  SPL_ACCOUNT_LAYOUT,
  Token,
  TOKEN_PROGRAM_ID,
  TokenAccount,
  TokenAmount,
} from "@raydium-io/raydium-sdk";
import * as spl from "@solana/spl-token";
import { connection, metaplex, wallet } from "../config";
import {
  IDexScreenerResponse,
  ISellSwapTmp,
  ITokenCurrency,
  ITxntmpData,
  SwapParam,
} from "./types";
import logger from "../logs/logger";
import { DEFAULT_BUY, TOTAL_SUPPLY, WSOL } from "./constants";
import { swap } from "../service/swap/swap";
import { saveTXonDB } from "../service/txn/TxService";
import { WSOL_TOKEN } from "../service/swap/raydium/raydiumSwap";
import { getPoolKeyMap, setPoolKeyMap } from "../service/sniper/sellService";
import { getTokenByMint } from "../service/db/token";
import { SniperBotConfig } from "../service/db/botConfigClass";
import { getCachedSolPrice } from "../service/sniper/getBlock";
import { formatAmmKeysById, formatAmmKeysByIdByTxHash } from "../service/swap/raydium/formatAmmByKeyId";
import { BN } from "bn.js";
import { DBToken } from "../models/token.model";
import chalk from "chalk";

const tokenPriceMap: Map<string, number> = new Map();

export const formatTimestamp = (timestamp: number) => {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds());

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
};

export async function sleepTime(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function chunkArray<T>(array: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(array.length / size) }, (v, i) =>
    array.slice(i * size, i * size + size)
  );
}

export function bufferFromUInt64(value: number | string) {
  let buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(BigInt(value));
  return buffer;
}

export function readBigUintLE(
  buf: Buffer,
  offset: number,
  length: number
): number {
  switch (length) {
    case 1:
      return buf.readUint8(offset);
    case 2:
      return buf.readUint16LE(offset);
    case 4:
      return buf.readUint32LE(offset);
    case 8:
      return Number(buf.readBigUint64LE(offset));
  }
  throw new Error(`unsupported data size (${length} bytes)`);
}

export const isWorkingTime = (): boolean => {
  const currentTime = new Date();
  const currentHour = currentTime.getUTCHours();
  const currentMinute = currentTime.getUTCMinutes();

  const workingHours = SniperBotConfig.getWorkingHours();
  if (workingHours.enabled === false) return true; // dont check working time

  const [startHour, startMinute] = workingHours.start.split(":").map(Number);
  const [endHour, endMinute] = workingHours.end.split(":").map(Number);

  const currentTimeInMinutes = currentHour * 60 + currentMinute;
  const startTimeInMinutes = startHour * 60 + startMinute;
  const endTimeInMinutes = endHour * 60 + endMinute;

  return (
    currentTimeInMinutes >= startTimeInMinutes &&
    currentTimeInMinutes <= endTimeInMinutes
  );
};

export const isRunning = (): boolean => {
  return SniperBotConfig.getIsRunning();
};

export const getSolPrice = async () => {
  const SOL_URL = `https://api.jup.ag/price/v2?ids=${WSOL}`;
  try {
    const BaseURL = SOL_URL;
    const response = await fetch(BaseURL);
    const data = await response.json();
    const price = data.data[WSOL]?.price;
    return price;
  } catch (error) {
    return 0;
  }
};

export const isSniping = (): boolean => {
  // return true;
  if (!isRunning()) return false;
  if (!isWorkingTime()) return false;
  return true;
};

export async function simulateTxn(txn: VersionedTransaction) {
  const { value: simulatedTransactionResponse } =
    await connection.simulateTransaction(txn, {
      replaceRecentBlockhash: true,
      commitment: "processed",
    });
  const { err, logs } = simulatedTransactionResponse;
  // console.log("\n🚀 Simulate ~", Date.now());
  if (err) {
    console.error("* Simulation Error:", err, logs);
    throw new Error(
      "Simulation txn. Please check your wallet balance and slippage." +
        err
    );
  }
}

export async function getWalletTokenAccount(): Promise<TokenAccount[]> {
  const walletTokenAccount = await connection.getTokenAccountsByOwner(
    wallet.publicKey,
    {
      programId: TOKEN_PROGRAM_ID,
    }
  );
  return walletTokenAccount.value.map((i) => ({
    pubkey: i.pubkey,
    programId: i.account.owner,
    accountInfo: SPL_ACCOUNT_LAYOUT.decode(i.account.data),
  }));
}

export async function getDexscreenerData(
  mint: string
): Promise<IDexScreenerResponse | null> {
  try {
    const url = `https://api.dexscreener.com/token-pairs/v1/solana/${mint}`;
    const response = await fetch(url);
    const data = await response.json();
    return data;
  } catch (error) {
    return null;
  }
}

export async function getTokenBalance_decimal(
  walletAddress: string,
  tokenMintAddress: string
) {
  try {
    // Get associated token account
    const associatedTokenAddress = spl.getAssociatedTokenAddressSync(
      new PublicKey(tokenMintAddress),
      new PublicKey(walletAddress)
    );

    const tokenAccountInfo = await connection.getTokenAccountBalance(
      associatedTokenAddress
    );
    // this return the value with decial
    return Number(tokenAccountInfo.value.amount);
  } catch (error) {
    return 0;
  }
}

export const getTokenPriceFromJupiter = async (mint: string) => {
  try {
    const BaseURL = `https://api.jup.ag/price/v2?ids=${mint}`;
    const response = await fetch(BaseURL);
    const data = await response.json();
    const price = data.data[mint]?.price;
    return price;
  } catch (error) {
    logger.error("Error fetching token price from Jupiter: " + error);
    return 0;
  }
};

export async function getTokenPrice_sol(mint: string, decimal:number): Promise<number> {
  try {
    let poolKeys = getPoolKeyMap(mint);
    const token = await getTokenByMint(mint);
    if (!poolKeys) {
      const poolId = token?.poolId;
      if (!poolId) return 0;
      const targetPoolInfo = await formatAmmKeysById(poolId);
      if (!targetPoolInfo) return 0;
      poolKeys = jsonInfo2PoolKeys(targetPoolInfo) as LiquidityPoolKeys;
      setPoolKeyMap(mint, poolKeys);
    }
    const slippageP = new Percent(1, 100);
    const MINT_TOKEN = new Token(TOKEN_PROGRAM_ID, mint, decimal);
    const inputTokenAmount = new TokenAmount(WSOL_TOKEN, 100);
    const poolInfo = await calculateReserves(poolKeys)
    const { currentPrice } = Liquidity.computeAmountOut({
      poolKeys,
      poolInfo,
      amountIn: inputTokenAmount,
      currencyOut: MINT_TOKEN,
      slippage: slippageP,
    });
    let price = 0;
    const decimalsDiff =
      currentPrice.baseCurrency.decimals - currentPrice.quoteCurrency.decimals;
    if ((currentPrice.baseCurrency as Token).mint.equals(spl.NATIVE_MINT)) {
      price =
        Number(currentPrice.denominator) /
        Number(currentPrice.numerator) /
        10 ** decimalsDiff;
    } else {
      price =
        (Number(currentPrice.numerator) / Number(currentPrice.denominator)) *
        10 ** decimalsDiff;
    }
    // No return zero value
    if (price === 0) {
      price = tokenPriceMap.get(mint) || 0;
    } else {
      tokenPriceMap.set(mint, price); // set last price
    }
    return price;
  } catch (error) {
    return tokenPriceMap.get(mint) || 0;
  }
}

export const calculateReserves = async (poolKeys: LiquidityPoolKeys): Promise<LiquidityPoolInfo> => {
  try {

    // const baseReserve = await getTokenAmount(poolKeys.baseVault, connection);
    // const quoteReserve = await getTokenAmount(poolKeys.quoteVault, connection);
    const [base, quote] = await Promise.all([
      await connection.getTokenAccountBalance(poolKeys.baseVault),
      await connection.getTokenAccountBalance(poolKeys.quoteVault)
    ])
    const baseReserve = new BN(base.value.amount);
    const quoteReserve = new BN(quote.value.amount);

    const status = new BN(1); // this isn't used so just send back a default value
    const lpDecimals = poolKeys.lpDecimals;
    // const lpSupply = new BN(await getTokenAmount(poolKeys.lpVault, connection));
    const lpSupply = new BN(1);// this isn't used so just send back a default value
    const startTime = new BN(0); // this isn't used so just send back a default value

    return {
      status,
      baseDecimals: poolKeys.baseDecimals,
      quoteDecimals: poolKeys.quoteDecimals,
      lpDecimals,
      baseReserve,
      quoteReserve,
      lpSupply: lpSupply.div(new BN(10).pow(new BN(lpDecimals))),
      startTime,
    };
  } catch (error) {
    console.error('Failed to calculate reserves:', error);
    throw error;
  }
}

export async function getTokenCurrencyInfo(
  mint: string,
  poolId: string,
  txHash?:string
): Promise<ITokenCurrency> {
  // {
  //   price_sol: 1.87716e-7,
  //   mc_usd: 36463.3496313,
  //   lqAmount_sol: 55,
  //   decimal: 6
  // }

  const mintData = await spl.getMint(connection, new PublicKey(mint));
  if(!mintData) {
    throw new Error("[ getTokenCurrencyInfo ] No metaData")
  }
  const decimals = mintData.decimals;

  let poolKeys;
  poolKeys = getPoolKeyMap(mint);
  if(!poolKeys) {
    let targetPoolInfo;
    if(txHash) {
      targetPoolInfo = await formatAmmKeysByIdByTxHash(poolId, txHash, decimals);
    }
    else targetPoolInfo  = await formatAmmKeysById(poolId);

    if (!targetPoolInfo) {
      throw new Error("There is no targetPoolInfo");
    }
    poolKeys = jsonInfo2PoolKeys(targetPoolInfo) as LiquidityPoolKeys;
    setPoolKeyMap(mint, poolKeys);
  }

  let poolInfo;
  try {
    // poolInfo = await Liquidity.fetchInfo({ connection, poolKeys });
    poolInfo = await calculateReserves(poolKeys)
  } catch (error) {
    throw new Error("Error fetching pool info");
  }

  // calc liquidity amount
  let wsol_amount, token_amount;
  if (poolKeys.baseMint.equals(spl.NATIVE_MINT)) {
    wsol_amount = poolInfo.baseReserve.toNumber() / LAMPORTS_PER_SOL;
      
    token_amount = poolInfo.quoteReserve
      .div(new BN(10).pow(new BN(decimals)))
      .toNumber();
  } else {
    token_amount = poolInfo.baseReserve
      .div(new BN(10).pow(new BN(decimals)))
      .toNumber();
      
    wsol_amount = poolInfo.quoteReserve.toNumber() / LAMPORTS_PER_SOL;
  }   

  const price_sol = wsol_amount / token_amount;
  // const { currentPrice } = Liquidity.computeAmountOut({
  //   poolKeys,
  //   poolInfo,
  //   amountIn: inputTokenAmount,
  //   currencyOut: MINT_TOKEN,
  //   slippage: slippageP,
  // });
  // let price_sol = 0;
  // const decimalsDiff = currentPrice.baseCurrency.decimals - currentPrice.quoteCurrency.decimals;
  
  // if ((currentPrice.baseCurrency as Token).mint.equals(spl.NATIVE_MINT)) {
  //   price_sol =
  //   currentPrice.denominator.mul(new BN(LAMPORTS_PER_SOL)).div(currentPrice.numerator).toNumber() / 10 ** decimalsDiff / LAMPORTS_PER_SOL;
  //   } else {
  //   price_sol =
  //     currentPrice.numerator.mul(new BN(LAMPORTS_PER_SOL)).div(currentPrice.denominator).toNumber() * 10 ** decimalsDiff / LAMPORTS_PER_SOL;
  // }
  // if(price_sol === 0) {
  //   price_sol = await DBToken.findOne({mint}).then(v => v?.buyPrice_sol || 0);
  // }
  let price_usd = Number(price_sol * getCachedSolPrice());
  const lqAmount_sol = wsol_amount;

  const mc_usd = price_usd * Number(mintData.supply) / 10 ** mintData.decimals;
  return {
    price_sol,
    mc_usd,
    lqAmount_sol,
    decimal: decimals,
  };
}

export const getTokenBurnPct = async (poolAddress: string):Promise<number> => {
  try {
    const acc = await connection.getMultipleAccountsInfo([
      new PublicKey(poolAddress),
    ]);
    const parsed = acc.map((v) =>
      v ? LIQUIDITY_STATE_LAYOUT_V4.decode(v.data) : null
    );
    const lpMint = parsed[0]?.lpMint;
    let lpReserve = parsed[0]?.lpReserve.toNumber() ?? 0; // Provide a default value of 0 if lpReserve is undefined
    if(lpMint) {
      const accInfo = await connection.getParsedAccountInfo(lpMint);
      const mintInfo = (accInfo?.value?.data as ParsedAccountData)?.parsed?.info; // Add type assertion
      lpReserve = lpReserve / Math.pow(10, mintInfo?.decimals);
      const actualSupply = mintInfo?.supply / Math.pow(10, mintInfo?.decimals);
      const burnAmt = lpReserve - actualSupply;
      const burnPct = (burnAmt / lpReserve) * 100;
      return burnPct;
    }
    
    return 0;
  } catch (error) {
    logger.error(`Error in getLPburntPercent: ${error}`);
    return 0;
  }
};

// Function to fetch pool info using a mint address
export async function fetchPoolInfoByMint(
  mint: string
): Promise<string | null> {
  try {
    const mintAddress = new PublicKey(mint);

    // Fetch program accounts for Raydium's AMM program (AmmV4)
    const accounts = await connection.getProgramAccounts(
      MAINNET_PROGRAM_ID.AmmV4, // Raydium AMM V4 Program ID
      {
        filters: [
          { dataSize: LIQUIDITY_STATE_LAYOUT_V4.span }, // Ensure the correct data size for liquidity pool state
          {
            memcmp: {
              // Memory comparison to match base mint
              offset: LIQUIDITY_STATE_LAYOUT_V4.offsetOf("baseMint"),
              bytes: mintAddress.toBase58(),
            },
          },
          {
            memcmp: {
              offset: LIQUIDITY_STATE_LAYOUT_V4.offsetOf("quoteMint"),
              bytes: spl.NATIVE_MINT.toBase58(),
            },
          },
        ],
      }
    );

    if (accounts.length === 0) {
      // If no account was found with mint as baseMint, try matching it as quoteMint
      const quoteAccounts = await connection.getProgramAccounts(
        MAINNET_PROGRAM_ID.AmmV4, // Raydium AMM V4 Program ID
        {
          filters: [
            { dataSize: LIQUIDITY_STATE_LAYOUT_V4.span }, // Ensure the correct data size for liquidity pool state
            {
              memcmp: {
                // Memory comparison to match quote mint
                offset: LIQUIDITY_STATE_LAYOUT_V4.offsetOf("quoteMint"),
                bytes: mintAddress.toBase58(),
              },
            },
          ],
        }
      );

      if (quoteAccounts.length === 0) {
        // throw new Error(`No pool found for mint: ${mint}`);
        console.log(`No pool found for mint: ${mint}`);
        return null;
      }

      // Use the first account found where mint is quoteMint
      const poolAccount = quoteAccounts[0];
      // return await decodePoolAndMarketInfo(poolAccount, mint);
      return  poolAccount.pubkey.toString();

    }

    // Use the first account found where mint is baseMint
    const poolAccount = accounts[0];
    // return await decodePoolAndMarketInfo(poolAccount, mint);
   return  poolAccount.pubkey.toString();
  } catch (error) {
    throw error;
  }
}

export async function sellTokenSwap (params: ISellSwapTmp): Promise<string | null> {
  const { mint, amount, isSellAll, reason, risk_mode, step, decimal } = params;
  try {
    let token;
    token = await getTokenByMint(mint);
    if (!token) {
      console.log("[ sellTokenSwap ] There is no this token in db.", mint);
      const tmpPoolId = await fetchPoolInfoByMint(mint);
      if(!tmpPoolId) return null;
      token = {
        decimal: decimal,
        poolId: tmpPoolId,
      };
    }
    const poolId = token?.poolId;
    
    if (isSellAll) {
      const swapParam: SwapParam = {
        mint,
        amount, // no decimals
        tip: 0.000001, // no decimals
        slippage: 100, // 0.1 ~ 100
        is_buy: false,
        isSellAll,
        poolId: token.poolId,
        decimal: decimal,
      };
      const swapRlt = await swap(swapParam);
      if(swapRlt?.txHash) {
        console.log(chalk.green(`[ sellTokenSwap ], ${mint}, has been sold and close account.`));
        return swapRlt.txHash;
      }
      return null;
    }
    if(!isSellAll && amount === 0) return null;
    const botBuyConfig = SniperBotConfig.getBuyConfig();
    const tmp_tmp =
      (botBuyConfig.jitoTipAmount.enabled
        ? botBuyConfig.jitoTipAmount.value
        : DEFAULT_BUY.jito_tip) || DEFAULT_BUY.jito_tip;
    const _tip = isSellAll ? 0.000001 : tmp_tmp;
    
    const swapParam: SwapParam = {
      mint,
      amount, // no decimals
      tip: _tip, // no decimals
      slippage: botBuyConfig.slippage.enabled
        ? botBuyConfig.slippage.value
        : DEFAULT_BUY.slippage, // 0.1 ~ 100
      is_buy: false,
      isSellAll,
      poolId,
      decimal,
    };
    const swapResult = await swap(swapParam);
    if (!isSellAll && swapResult && amount > 0) {
      const investedPrice_sol = token?.buyPrice_sol || 0;

      const { txHash, price: swapPrice, inAmount, outAmount } = swapResult;
      if (!txHash) return null;
      logger.info(`[ - ] 💰 sell swap tx: https://solscan.io/tx/${txHash}`);

      const profit = Number(swapPrice - investedPrice_sol) * amount;
      const profitPercent = Number(swapPrice / investedPrice_sol - 1) * 100;
      let description = "";
      switch (reason) {
        case "burnAmtChange": {
          description = `Burn amount is less than setting value in ${risk_mode} risk mode.`;
          break;
        }
        case "lowPrice": {
          description = `Too Low Price ${risk_mode} risk mode.`;
          break;
        }
        case "manualSell": {
          description = `Manually triggered sale execution`;
          break;
        }
        case "sellStep": {
          description = `Sell step ${step[0]}, Sell ${step[1]}% in ${risk_mode} risk mode.`;
          break;
        }
        case "timeExceed": {
          description = `Market cap below $7K threshold after 48h holding period - executing ${risk_mode} risk exit strategy`;
          break;
        }
        case "lowLiquidity": {
          description = `Low liquidity - executing ${risk_mode} risk exit strategy`;
          break;
        }
      }
      
      const save_data: ITxntmpData = {
        is_buy: false,
        txHash,
        mint,
        swapPrice_sol: swapPrice,
        swapTokenAmount: swapParam.amount,
        swapAmount_sol: outAmount,
        swapFee_sol: _tip,
        swapMC_usd: swapPrice * TOTAL_SUPPLY * getCachedSolPrice(),
        swapProfit_sol: profit,
        swapProfitPercent: profitPercent,
        poolId: "", // no need this for sell tx
        isHighRisk: false, // no need this for sell tx
        description
      };
      saveTXonDB(save_data);
    }
    if(swapResult?.txHash) return swapResult.txHash;
    return null;
  } catch (error) {
    logger.error("[ sell ] 💰 sell swap error" + error);
    return null;
  }
};

export const getCSupplyfromMint = async (mint: string): Promise<number> => {
  const tokenPublicKey = new PublicKey(mint);
  const mintInfo = await spl.getMint(connection, tokenPublicKey);
  return Number(mintInfo.supply);
};

export const getMetadataFromMint = async (mint: string) => {
  try {
    const mintAddress = new PublicKey(mint);
    const metadata = await metaplex.nfts().findByMint({ mintAddress });
    return metadata;
    // { This is genMint() response.
    //   address: PublicKey [PublicKey(CKZth...VBxypump)] {
    //     _bn: <BN: a83233...80322f>
    //   },
    //   mintAuthority: null,
    //   supply: 999999964233335n,
    //   decimals: 6,
    //   isInitialized: true,
    //   freezeAuthority: null,
    //   tlvData: <Buffer >
    // }
  } catch (error: any) {
    logger.error("getMetadataFromMint error" + error.message);
  }
};

export const checkRugToken = async (mint: string) => {
  try {
    const mintAddress = new PublicKey(mint);
    const metadata = await spl.getMint(connection, mintAddress);
    let is_rug = false;
    if (!metadata) is_rug = true;
    if (metadata.mintAuthority) is_rug = true;
    if (metadata.freezeAuthority) is_rug = true;
    return is_rug;
  } catch (error: any) {
    logger.error("checkRugToken error" + error.message);
  }
};
export const getSwapAmountByTxHash = async (txHash: string, decimal:number) => {
  try {
    let txn;
    while(!txn) {
      txn = await connection.getParsedTransaction(txHash,
        { maxSupportedTransactionVersion: 0 },
      );
      sleepTime(2000);
    }
    
    if (
      txn &&
      txn.meta &&
      txn.meta.preTokenBalances &&
      txn.meta.postTokenBalances
    ) {
    const preData = txn.meta.preTokenBalances;
    const postData = txn.meta.postTokenBalances;
      let tokenamount = 0;
      let wsolamount = 0;
      const mints: { mint: string; amount: number }[] = [];
      for (const item1 of preData) {
        const _mint1 = item1.mint;
        const _owner1 = item1.owner;
        for (const item2 of postData) {
          const _mint2 = item2.mint;
          const _owner2 = item2.owner;
          if (_mint1 === _mint2 && _owner1 === _owner2) {
            const deltaAmount =
              Number(item1.uiTokenAmount.uiAmount) -
              Number(item2.uiTokenAmount.uiAmount);
            const mint = _mint1;
            if (deltaAmount === 0) continue;
            mints.push({ mint: mint, amount: deltaAmount });
          }
        }
      }
      wsolamount = Math.abs(mints[0].mint === WSOL ? mints[0].amount : mints[1].amount);
      tokenamount = Math.abs(mints[1].mint === WSOL ? mints[0].amount : mints[1].amount);
      return {
        tokenamount,
        wsolamount
      };
    }
  } catch (error) {
    console.log("error in getSwapAmountByTxHash", error);
    return {
      tokenamount: 0,
      wsolamount: 0
    }
  }
}

export const getInitQLAmount_sol = async (txHash:string):Promise<number> => {
  try {
    const txn = await connection.getParsedTransaction(txHash,
      { maxSupportedTransactionVersion: 0 },
    );
    
    if (
      txn &&
      txn.meta &&
      txn.meta.preTokenBalances &&
      txn.meta.postTokenBalances
    ) {
        const pre_sol = txn.meta.preBalances;
        const post_sol = txn.meta.postBalances;
        const fee = 0.2;
        return Math.abs((pre_sol[0] - post_sol[0]) / LAMPORTS_PER_SOL - fee);
      }
      return 0;
    }catch(error) {
      logger.error("getInitialLiquidity_sol error" + error);
      return 0;
    }
  }