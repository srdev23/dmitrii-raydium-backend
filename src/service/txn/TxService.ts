import { PublicKey } from "@solana/web3.js";
import { getMint } from "@solana/spl-token";
import { connection, metaplex } from "../../config";
import { getCachedSolPrice } from "../sniper/getBlock";
import { createAlert } from "../db/alert";
import { SniperBotConfig } from "../db/botConfigClass";
import { createTransaction } from "../db/txn";
import { createToken, getTokenByMint } from "../db/token";
import logger from "../../logs/logger";
import { IAlertMsg, Itoken, ITokenMetaData, ITxn, ITxntmpData } from "../../utils/types";
import { getIsBurnTxn } from "../sniper/sellService";
import { getlaunchTxhashbyMint } from "../sniper/sniperService";
import { getInitQLAmount_sol } from "../../utils/utils";

/*
 * @description Save transaction data to db, make alert if needed
 */

export async function getTokenMetaData(mint: string): Promise<ITokenMetaData> {
  try {
    const token = await getTokenByMint(mint);
    if (token) {
      return {
        tokenName: token.tokenName,
        tokenSymbol: token.tokenSymbol,
        tokenImage: token.tokenImage,
      };
    }

    const metaData = await metaplex
      .nfts()
      .findByMint({ mintAddress: new PublicKey(mint) });
      
    const tokenName = metaData.name || "UNKNOWN";
    const tokenSymbol = metaData.symbol || "UNKNOWN";
    const tokenImage = metaData.json?.image || "UNKNOWN";

    return { tokenName, tokenSymbol, tokenImage };
  } catch (error) {
    return {
      tokenName: "UNKNOWN",
      tokenSymbol: "UNKNOWN",
      tokenImage: "UNKNOWN",
    };
  }
}


export const saveTXonDB = async (save_data: ITxntmpData) => {
  try {
    const {
      is_buy,
      txHash,
      mint,
      swapPrice_sol,
      swapTokenAmount,
      swapAmount_sol,
      swapFee_sol ,
      swapMC_usd,
      swapProfit_sol,
      swapProfitPercent,
      poolId,
      isHighRisk,
      description
    } = save_data; //

    // save txn to db
    const is_burn = getIsBurnTxn(txHash);
    const token = await getTokenByMint(mint);
    const newTxn:ITxn = {
      txHash: txHash,
      mint: mint,
      swap: is_burn ? "BURN" : is_buy ? "BUY" : "SELL",
      swapTime: Date.now(),
      swapPrice_sol: is_burn ? 0 : Number(swapPrice_sol || 0),
      swapTokenAmount: Number(swapTokenAmount || 0),
      swapAmount_sol: is_burn ? 0 : Number(swapAmount_sol || 0),
      swapProfit_sol: is_burn ? 0 :  Number(swapProfit_sol || 0),
      swapProfitPercent: is_burn ? 0 : Number(swapProfitPercent || 0),
      swapFee_sol: Number(swapFee_sol || 0),
      
      swapMC_usd: Number(swapMC_usd || 0),
      buyMC_usd: Number(is_buy ? swapMC_usd : (token?.buyMC_usd || swapMC_usd)),
    
      sol_price: Number(getCachedSolPrice()),
      description: description,
    };
    createTransaction(newTxn);

    
    const { tokenName, tokenSymbol, tokenImage } = await getTokenMetaData(mint);
    // save token on db
    if(is_buy) {
      const mintTxHash = getlaunchTxhashbyMint(mint) || "";
      const initLQAmount = await getInitQLAmount_sol(mintTxHash);
      const newToken:Itoken = {
        mint: mint,
        tokenName: tokenName,
        tokenSymbol: tokenSymbol,
        tokenImage: tokenImage,
        tokenCreateTime: Date.now(),
        poolId: poolId,
        decimal: save_data.decimal || 6,
        buyPrice_sol: Number(swapPrice_sol  || 0),
        buyTokenAmount: Number(swapTokenAmount || 0),
        buyMC_usd: Number(swapMC_usd || 0),
        isManualSell: false,
        isHighRisk: isHighRisk,
        initLQAmount: Number(initLQAmount || 0),
      };
      await createToken(newToken);
    }

  } catch (error) {
    console.log("[ TxSevice ]" + error);
  }
};

export const saveAlertonDB = async (mint: string) => {
  try {
    // create alert if needed
    const isAlertNeed = SniperBotConfig.getIsAlertEnabled();
    if (!isAlertNeed) return;
    const token  = await getTokenByMint(mint);
    if (!token) return;
    const newAlert: IAlertMsg = {
      imageUrl: token.tokenImage,
      title: `${token.tokenName} (${token.tokenSymbol})`,
      content: `💎Token status upgraded: Now meets low-risk verification criteria`,
      link: mint,
      time: Date.now(),
      isRead: false,
    };
    createAlert(newAlert);
  } catch (error: any) {
    logger.error(`[ TxSevice ] saveAlertonDB ${error.message}`);
  }
}
