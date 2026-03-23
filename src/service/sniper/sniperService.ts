import { Commitment, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getMint, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { jsonInfo2PoolKeys, LiquidityPoolKeys } from "@raydium-io/raydium-sdk";
import chalk from "chalk";
import { swap } from "../swap/swap";
import logger from "../../logs/logger";
import { saveTXonDB } from "../txn/TxService";
import { getCachedSolPrice } from "./getBlock";
import { connection, START_TXT, wallet } from "../../config";
import { SniperBotConfig } from "../db/botConfigClass";
import { getPoolKeyMap, setPoolKeyMap } from "./sellService";
import { DEFAULT_BUY, RAYDIUM_IMG, WSOL } from "../../utils/constants";
import { formatAmmKeysByAccounts, formatAmmKeysById } from "../swap/raydium/formatAmmByKeyId";
import {
  getWalletBalanceFromCache,
  startBalanceMonitor,
} from "./getWalletBalance";
import {
  SwapParam,
  ITxntmpData,
  IDexScreenerResponse,
  IAlertMsg,
  InitialPoolInfo,
} from "../../utils/types";
import {
  checkRugToken,
  getDexscreenerData,
  getTokenBurnPct,
  isSniping,
} from "../../utils/utils";
import { createAlert } from "../db/alert";

//----------------------- Raydium API -----------------------//
export const RAYDIUM_KEY = "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8";
const RAYDIUM_PUBLIC_KEY = new PublicKey(RAYDIUM_KEY);
const COMMITMENT_LEVEL = "confirmed" as Commitment;
const CREATE_INSTRUCTION = "initialize2";

//----------------------- Variable -----------------------//
const txHashMap = new Map<string, string>(); // <mint, txHash>
export const getlaunchTxhashbyMint = (mint: string) => txHashMap.get(mint);

//----------------------- Token validation check 2 buy -----------------------//
export const validateToken = async (param: InitialPoolInfo): Promise<{
  MC: number;
  decimal: number;
  isValid: boolean;
  isHighRisk: boolean;
} | null> => {
  // min Liquidity, age(from, to), fdv(min, max), min holders, last min txns, max gas price,
  try {
    const { mint, poolId, wsolReserve, tokenReserve, lpReserve, lpDecimals, created_timestamp } = param;
    const botBuyConfig = SniperBotConfig.getBuyConfig();
    const txHash = txHashMap.get(mint);
    if (!txHash) return null;
    const [allAccounts, dexScreenerRes, is_rug, burnPct] =
    // const [allAccounts, dexScreenerRes, currencyInfo, is_rug, burnPct] =
      await Promise.all([
        connection.getProgramAccounts(TOKEN_PROGRAM_ID, {
          filters: [
            { dataSize: 165 },
            { memcmp: { offset: 0, bytes: new PublicKey(mint).toBase58() } },
          ],
        }),
        getDexscreenerData(mint), // dexscreener data
        // getTokenCurrencyInfo(mint, poolId, txHash), // currency info : price_sol, mc_usd, lqAmount_sol, decimal
        checkRugToken(mint),
        getTokenBurnPct(poolId), // burn percentage
      ]);

    if (is_rug) {
      return null;
    }

    const _holders = allAccounts.length || 0;
    const _age = (Date.now() - created_timestamp) / 1000; // second
    const _price_sol = wsolReserve / tokenReserve;
    const _mc = _price_sol * getCachedSolPrice() * param.totalSupply;

    let start_T = 0;
    let end_T = 30 * 60;
    if (botBuyConfig.age.enabled) {
      start_T = botBuyConfig.age.start;
      end_T = botBuyConfig.age.end;
    }

    let isValid = true;
    let isHighRisk = true; // this is high risk token at first
    // age check
    if (_age < start_T || _age > end_T) {
      return null;
    }
    if (
      botBuyConfig.fdv.enabled &&
      !(botBuyConfig.fdv.min <= _mc && _mc <= botBuyConfig.fdv.max)
    )
      return null;

    if (
      botBuyConfig.minHolders.enabled &&
      _holders < botBuyConfig.minHolders.value
    )
      return null;

    //----------------------- Token risk check -----------------------//
    // const initLQAmount = await getInitQLAmount_sol(txHash); // initial liquidity amount
    const initLQAmount = wsolReserve;
    if (!botBuyConfig.buyHighRisk) {
      //Check Locked/Burned Initial liquidity amount >= input_liquidity and burned 100% : set Low Risk strategy
      if (initLQAmount >= botBuyConfig.initLQAmount && burnPct === 100)
        isHighRisk = false;
      else return null;
    } else {
      //Check Locked/Burned Initial liquidity amount >= input_liquidity and burned 100% : set Low Risk strategy
      if (initLQAmount >= botBuyConfig.initLQAmount && burnPct === 100)
        isHighRisk = false;
      else isHighRisk = true;
    }
    //----------------------- Token last min txn check -----------------------//
    if (botBuyConfig.lastMinuteTxns.enabled) {
      // @ts-ignore
      const dexScreenerData: IDexScreenerResponse = dexScreenerRes[0];
      if (!dexScreenerData) {
        return null;
      }
      const _txns =
        dexScreenerData.txns.m5.buys + dexScreenerData.txns.m5.sells || 0;
      if (
        botBuyConfig.lastMinuteTxns.enabled &&
        _txns < botBuyConfig.lastMinuteTxns.value
      )
        return null;
    }
    return {
      isValid,
      MC: _mc,
      decimal: param.baseDecimals,
      isHighRisk,
    };
  } catch (error: any) {
    logger.error(`[ sniper ] ${param.mint} Token validation error: ${error.message}`);
    return null;
  }
};

//----------------------- Token Monitoring to buy -----------------------//
const tokenMonitorThread2Buy = async (param: InitialPoolInfo) => {
  const { mint, poolId, created_timestamp } = param;
  const BUY_MORNITOR_CYCLE = SniperBotConfig.getBuyIntervalTime();
  const now = Date.now();
  const run = async () => {
    if (!isSniping()) return;
    if (Date.now() - now >= 10 * 60 * 1000) return;
    try {
      const botBuyConfig = SniperBotConfig.getBuyConfig();
      const _age = (Date.now() - new Date(created_timestamp).getTime()) / 1000; // second
      const end_T = botBuyConfig.age.end;
      if (botBuyConfig.age.enabled && _age >= end_T) {
        console.log(`[ sniper ] Token ${mint} 's age is over. Skipping...`);
        return;
      }
      const here = Date.now();
      // console.log(chalk.blue(`             ${mint} validation check start...`));
      const validChkRlt = await validateToken(param);
      if (validChkRlt) {
        const { isValid, MC, decimal, isHighRisk } = validChkRlt;
        //----------------------- Token buy -----------------------//
        if (isValid) {
          logger.info(
            chalk.green(
              `[ sniper ] ${mint} is valid. Buying... ${Date.now()}, ${
                Date.now() - here
              }ms, ${isHighRisk ? "high" : "low"}-mode`
            )
          );

          let poolKeys;
          poolKeys = getPoolKeyMap(mint); // get pool keys from previous calc

          if (!poolKeys) {
            const targetPoolInfo = await formatAmmKeysById(poolId);
            if (!targetPoolInfo) {
              logger.error(`[ sniper ] ${mint} pool not found`);
              return;
            }
            const poolKeys = jsonInfo2PoolKeys(
              targetPoolInfo
            ) as LiquidityPoolKeys;
            setPoolKeyMap(mint, poolKeys);
          }
          //----------------------- Token buy initialize -----------------------//
          const tip_sol =
            (botBuyConfig.jitoTipAmount.enabled
              ? botBuyConfig.jitoTipAmount.value
              : DEFAULT_BUY.jito_tip) || DEFAULT_BUY.jito_tip;

          const swapAmount_sol = botBuyConfig.investmentPerToken.enabled
            ? botBuyConfig.investmentPerToken.value
            : DEFAULT_BUY.amount;

          const walletBalance = getWalletBalanceFromCache(); // get wallet balance from cache
          if(walletBalance < swapAmount_sol + tip_sol + 0.003) {
            logger.info(`[ sniper ] ${mint} wallet balance is not enough. Skipping...`);
            const newAlert:IAlertMsg = {
              imageUrl: RAYDIUM_IMG,
              title: "Insufficient Wallet Balance",
              content: `🚨 Your wallet needs more SOL to continue trading! 
              Current operation has been paused for your safety. Please top up your wallet to resume trading operations.`,
              link: wallet.publicKey.toBase58(),
              time: Date.now(),
              isRead: false,
            }
            await createAlert(newAlert);
            // bot turn off
            const botMainconfig = SniperBotConfig.getMainConfig();
            await SniperBotConfig.setMainConfig({
              ...botMainconfig,
              isRunning: false
            });
            return;          
          }

          const swapParam: SwapParam = {
            mint: mint,
            amount: swapAmount_sol,
            tip: tip_sol,
            slippage: botBuyConfig.slippage.enabled
              ? botBuyConfig.slippage.value
              : DEFAULT_BUY.slippage,
            is_buy: true,
            isSellAll: false,
            poolId,
            decimal,
            initialPoolInfo: param,
          };
          const swapResult = await swap(swapParam);
          // let swapResult = await swap(swapParam);
          // swapResult = null;

          //----------------------- Token buy success -----------------------//
          if (swapResult) {
            const { txHash, price, inAmount, outAmount } = swapResult;
            if (!txHash) return;
            const risk_mode = isHighRisk ? "high" : "low";
            logger.info(
              `[ - ] ⛳ buy swap tx: https://solscan.io/tx/${txHash} ${risk_mode}`
            );
            const description = `Buy in ${risk_mode} risk mode.`;
            const swapMC_usd = price * param.totalSupply * getCachedSolPrice();
            const save_data: ITxntmpData = {
              is_buy: true,
              txHash,
              mint,
              swapPrice_sol: price,
              swapTokenAmount: outAmount,
              swapAmount_sol: inAmount,
              swapFee_sol: tip_sol,
              swapMC_usd,
              swapProfit_sol: 0,
              swapProfitPercent: 0,
              poolId,
              isHighRisk,
              description,
              decimal,
            };
            await saveTXonDB(save_data);
            return;
          }
        }
      }
      setTimeout(run, BUY_MORNITOR_CYCLE);
    } catch (error) {
      logger.error(`[ sniper ] Monitor error: ${error}`);
      setTimeout(run, BUY_MORNITOR_CYCLE);
    }
  };
  run();
};

//----------------------- Sniper Service -----------------------//
export async function sniperService() {
  startBalanceMonitor();
  logger.info(START_TXT.sniper);
  try {
    connection.onLogs(
      RAYDIUM_PUBLIC_KEY,
      async ({ logs, err, signature }) => {
        try {
          if (err) return;
          if (!isSniping()) return;

          if (logs && logs.some((log) => log.includes(CREATE_INSTRUCTION))) {
            const found_t = Date.now();
            const txn = await connection.getParsedTransaction(signature, {
              maxSupportedTransactionVersion: 0,
              commitment: "confirmed",
            });

            if (
              txn &&
              txn.meta &&
              txn.meta.preTokenBalances &&
              txn.meta.postTokenBalances
            ) {
              //@ts-ignore
              const accounts = (txn?.transaction.message.instructions).find((ix) => ix.programId.toBase58() === RAYDIUM_KEY).accounts as PublicKey[];
              if (!accounts) {
                console.log("No accounts found in the transaction.");
                return;
              }
              // 8: token, 9: wsol
              // const mint = accounts[8]; // this is new launched token
              const mint =
                accounts[8].toBase58() === WSOL ? accounts[9] : accounts[8]; // this is new launched token
              if (
                accounts[8].toBase58() !== WSOL &&
                accounts[9].toBase58() !== WSOL
              ) {
                return;
              }
              const poolId = accounts[4]; // this is pool id
              const signer = txn.transaction.message.accountKeys
                .find(
                  (key: any) =>
                    key.signer && key.writable && key.source === "transaction"
                )
                ?.pubkey.toBase58();

              const preTokenBal = txn.meta.preTokenBalances.find(
                (tb) => tb.mint === mint.toBase58() && tb.owner === signer
              );
              const preLPTokenBal = txn.meta.preTokenBalances.find(
                (tb) => tb.mint !== mint.toBase58() && tb.owner === signer
              );
              const postTokenBal = txn.meta.postTokenBalances.find(
                (tb) => tb.mint === mint.toBase58() && tb.owner === signer
              );
              const postLPTokenBal = txn.meta.postTokenBalances.find(
                (tb) => tb.mint !== mint.toBase58() && tb.owner === signer
              );
              const pre_sol = txn.meta.preBalances;
              const post_sol = txn.meta.postBalances;
              const fee = 0.2;
              const wsolReserve = Math.abs((pre_sol[0] - post_sol[0]) / LAMPORTS_PER_SOL - fee);
              const tokenReserve =
                (preTokenBal?.uiTokenAmount.uiAmount ?? 0) -
                (postTokenBal?.uiTokenAmount.uiAmount ?? 0);
              const lpReserve =
                (postLPTokenBal?.uiTokenAmount.uiAmount ?? 0) -
                (preLPTokenBal?.uiTokenAmount.uiAmount ?? 0);
              const baseDecimals = preTokenBal?.uiTokenAmount.decimals ?? 0;
              const lpDecimals = postLPTokenBal?.uiTokenAmount.decimals ?? 0;
              const [ totalSupply, targetPoolInfo ] = await Promise.all([
                getMint(connection, mint).then(mintInfo => Number(mintInfo.supply) / 10 ** mintInfo.decimals),
                formatAmmKeysByAccounts(accounts, baseDecimals)
              ])

              // const totalSupply = Number((await getMint(connection, mint)).supply);
              // const targetPoolInfo = await formatAmmKeysByAccounts(accounts, baseDecimals);
              const poolKeys = jsonInfo2PoolKeys(
                targetPoolInfo
              ) as LiquidityPoolKeys;
              setPoolKeyMap(mint.toBase58(), poolKeys);
              console.log(
                chalk.blue(
                  `[ sniper ] 🎯 New Token found & monitor start: ${mint}`
                ),
                Date.now(),
                Date.now() - found_t
              );
              txHashMap.set(mint.toBase58(), signature);
              const param: InitialPoolInfo = {
                mint: mint.toBase58(),
                poolId: poolId.toBase58(),
                baseMint: accounts[8].toBase58(),
                quoteMint: accounts[9].toBase58(),
                totalSupply,
                wsolReserve,
                tokenReserve,
                lpReserve,
                lpDecimals,
                baseDecimals,
                created_timestamp: Date.now(),
              };
              tokenMonitorThread2Buy(param);
            }
          }
        } catch (e: any) {
          logger.error("[ * ] onLogs error: " + e.message + " " + signature);
        }
      },
      COMMITMENT_LEVEL
    );
  } catch (e: any) {
    logger.error("[ sniperService ] " + e.message);
  }
}
