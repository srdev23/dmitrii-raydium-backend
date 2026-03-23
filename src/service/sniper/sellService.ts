import { LiquidityPoolKeys } from "@raydium-io/raydium-sdk";
import logger from "../../logs/logger";
import { START_TXT, wallet } from "../../config";
import { getTokenByMint } from "../db/token";
import { SniperBotConfig } from "../db/botConfigClass";
import { getTransactionsByMint } from "../db/txn";
import { ISellSwapTmp } from "../../utils/types";
import { getWalletTokensList } from "../assets/assets";
import { getTokenBalance_decimal, getTokenCurrencyInfo, sellTokenSwap } from "../../utils/utils";

const SELL_MORNITOR_CYCLE = SniperBotConfig.getSellIntervalTime();
const LQ_DELTA = 1;

const isMonitor: Map<string, boolean> = new Map();
const tokenSellingStep: Map<string, number> = new Map();
const tokenCreatedTime: Map<string, number> = new Map();

//------------------- poolkey Map store --------------------//
const poolKeyMap: Map<string, LiquidityPoolKeys> = new Map();

export function getPoolKeyMap(mint: string) {
  return poolKeyMap.get(mint);
}
export function setPoolKeyMap(mint: string, poolKey: LiquidityPoolKeys) {
  poolKeyMap.set(mint, poolKey);
}

//------------------- TxHash store --------------------//
const isBurnTxn: Map<string, boolean> = new Map();
export function setIsBurnTxn(txHash:string) {
  isBurnTxn.set(txHash, true)
}
export function getIsBurnTxn(txHash:string) {
  return isBurnTxn.get(txHash);
}

let botSellConfig = SniperBotConfig.getSellConfig();

const tokenMonitorThread2Sell = async (mint: string) => { 
//--------------------------- Initialize  ---------------------------//

  const [token, tokenTxns] = await Promise.all([
    getTokenByMint(mint),
    getTransactionsByMint(mint)
  ]);
  
  if (!token) return;

  const { 
    buyPrice_sol: investedPrice_sol,
    decimal,
    buyTokenAmount: investedAmount,
    tokenCreateTime 
  } = token;
  
  const sellTxnSize = tokenTxns.length - 1;
  
  tokenCreatedTime.set(mint, tokenCreateTime);
  tokenSellingStep.set(mint, sellTxnSize);


//--------------------------- Monitor this token  ---------------------------//
  async function MonitorThread() {
    try {
      const start_sell = Date.now();

      // isMonitor.set(mint, true);
      const now = Date.now();
      console.log("token monitor thread start: ", mint, now);

      if(!token) return;
      const [currentTokenAmount_decimal, currencyInfo, updatedToken] = await Promise.all([
        getTokenBalance_decimal(
          wallet.publicKey.toBase58(),
          mint
        ),
        getTokenCurrencyInfo(mint, token.poolId),
        getTokenByMint(mint)
      ]);

      console.log("sell condition checking time: ", Date.now() - start_sell);
      //------------------------- define sell mode (high or low)  -------------------------//
      const currentPrice_sol = currencyInfo.price_sol;
      const currentLQ_sol = currencyInfo.lqAmount_sol;
      const currentTokenAmount = currentTokenAmount_decimal / 10 ** decimal;
      const currentMC_usd = currencyInfo.mc_usd;

      if (currentTokenAmount === 0) return;

      let now_risk_mode: "high" | "low" = updatedToken?.isHighRisk ? "high" : "low";
      
      const createdTime = tokenCreatedTime.get(mint) || 0;
      
      const isHighRisk = token.isHighRisk;
      const sellSetting = isHighRisk ? botSellConfig.high : botSellConfig.low;
      
      const sellRules = sellSetting.saleRules;// default
      const exitPricePct = sellSetting.exitPricePct;
      const exitLQPct = sellSetting.exitLQPct;
      
      //--------------------------- check if need to sell  ---------------------------//
      let need2SellAll = false;
      let reason:("lowPrice" | "timeExceed" | "manualSell" | "burnAmtChange" | "sellStep" | "lowLiquidity") = "lowPrice";
      const priceRaisePct = (currentPrice_sol / investedPrice_sol - 1) * 100;
      const lqRaisePct = (currentLQ_sol / token.initLQAmount - 1) * 100;

      if (currentMC_usd < 7000 && now - createdTime > 2 * 24 * 60 * 60 * 1000) {
        // Auto sell tokens if MC < $7K and age > 48h
        logger.info(`[ sell ] 💯 sell ${mint} because of MC < $7K and age > 48h`);
        reason = "timeExceed";
        need2SellAll = true;
      }

      if (priceRaisePct * -1 >= exitPricePct) {
        logger.info(`[ sell ] 💯 sell cuz low price: ${mint}`);
        reason = "lowPrice";
        need2SellAll = true;
      }
      if(lqRaisePct * -1 >= exitLQPct) { // currentLQ_sol < token.initLQAmount, 1 SOL
        logger.info(`[ sell ] 💯 sell cuz low liquidity: ${mint}, ${currentLQ_sol} < ${token.initLQAmount}`);
        reason = "lowLiquidity";
        need2SellAll = true;
      }
      
      if(need2SellAll) {
        const params: ISellSwapTmp = {
          mint,
          amount: currentTokenAmount,
          isSellAll: false,
          reason: reason,
          step: [0, 0],
          risk_mode: now_risk_mode,
          decimal: token.decimal
        }
        const txHash = await sellTokenSwap(params);
        if(txHash) return;
      }

      //------------------------------------ sell step ---------------------------------------------//
      const chk_step = tokenSellingStep.get(mint) || 0;
      if(chk_step >= sellRules.length) return;
      const sellSumPercent = sellRules.reduce((acc, rule) => acc + rule.percent, 0);
        /*
        step1: 50 %
        step2: 50 %   <------ chk_step
        step3: 0 %  }
        step4: 0 %  } some of this is remainPercent = 0
        */
      if (priceRaisePct >= sellRules[chk_step].revenue) {
    
        const sellPercent = sellRules[chk_step].percent;
        let remainPercent = 0;
        for(let i = chk_step + 1; i < 4; i++) remainPercent += sellRules[i].percent;

        let sellAmount = 0;
        if(remainPercent === 0 && sellSumPercent === 100) sellAmount = currentTokenAmount; // sell all in this step
        else sellAmount = Math.min((investedAmount * sellPercent) / 100, currentTokenAmount);

        logger.info(`[ sell ] ${mint} sellstep: ${chk_step + 1}, ${sellPercent}% in ${now_risk_mode} mode`);
        console.log("start sell txn ", Date.now(), Date.now() - start_sell);
        const txHash = await sellTokenSwap({
          mint,
          amount: sellAmount,
          isSellAll: false,
          reason: "sellStep",
          step: [chk_step + 1, sellPercent],
          risk_mode: now_risk_mode,
          decimal: token.decimal
        });

        console.log("sell done;", Date.now() - start_sell);
        if(txHash) {
          tokenSellingStep.set(mint, chk_step + 1);
        }
      }
      setTimeout(MonitorThread, SELL_MORNITOR_CYCLE);
    } catch (error:any) {
      logger.error("[ sellService Interval ] " + error);
      setTimeout(MonitorThread, SELL_MORNITOR_CYCLE);
    }
  };
  MonitorThread();
};

export const sellMonitorService = async () => {
  logger.info(START_TXT.sell);
  async function monitorLoop() {
    try {
      botSellConfig = SniperBotConfig.getSellConfig();
      const tokens = await getWalletTokensList(wallet.publicKey);
      if(tokens.length > 0) await Promise.all(
        tokens.map(async (token) => {
          if (!isMonitor.get(token.mint) && token.amount > 0) {
            isMonitor.set(token.mint, true);
            tokenMonitorThread2Sell(token.mint);
          }
        })
      );
      setTimeout(monitorLoop, 10 * 1000);
    } catch (error:any) {
      logger.error("[ sellMonitorService ]" + error);
      setTimeout(monitorLoop, 10 * 1000);
    }
  }
  monitorLoop();
};
