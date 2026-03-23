import { Router } from "express";
import logger from "../../logs/logger";
import { config, metaplex, wallet } from "../../config";
import { getCachedSolPrice } from "../../service/sniper/getBlock";
import { ISellSwapTmp, ITokenAnalysisData, ITxn } from "../../utils/types";
import jwt from "jsonwebtoken";

import {
  getCalculatedTableData,
  getSolBananceFromWallet,
  getTokenDataforAssets,
  getTotalTokenDataforAssets,
  getWalletTokensList,
} from "../../service/assets/assets";
import {
  getTokenBalance_decimal,
  sellTokenSwap,
  sleepTime,
} from "../../utils/utils";
import { getTokenByMint } from "../../service/db/token";
import { DBTxn } from "../../models/txn.model";
import { DBToken } from "../../models/token.model";
import { DBAlert } from "../../models/alert.model";
import { PublicKey } from "@solana/web3.js";
import { getAuthorizedUser } from "../../middleware/auth";
import { DBPoolInfo } from "../../models/poolInfo.model";

const router = Router();

router.get("/", async (req, res) => {
  try {
    // assets/?limit=10&offset=0&sort_field=total_invested&sort_order=desc
    const limit = parseInt(req.query.limit as string) || 50;
    const offset = parseInt(req.query.offset as string) || 0;
    const search = (req.query.search as string) || "";
    const sortField = (req.query.sort_field as string) || "";
    const sortOrder = (req.query.sort_order as string) || "desc";
    const show_zero = req.query.show_zero === "true";
    const totalData: ITokenAnalysisData[] = await getTotalTokenDataforAssets();
    const zeroData = !show_zero
      ? totalData
      : totalData.filter((item) => Number(item.currentTokenAmount) > 0);

    const filteredData = search
      ? zeroData.filter(
          (item) =>
            item.tokenName?.toLowerCase().includes(search.toLowerCase()) ||
            item.tokenSymbol?.toLowerCase().includes(search.toLowerCase()) ||
            item.mint.toLowerCase().includes(search.toLowerCase())
        )
      : zeroData;

    const sortedData =
      sortField !== ""
        ? [...filteredData].sort((a, b) => {
            let aValue, bValue;
            if (sortField === "age") {
              aValue = a.tokenCreateTime;
              bValue = b.tokenCreateTime;
            } else if (sortField === "tokenName") {
              aValue = a.tokenName?.toLowerCase();
              bValue = b.tokenName?.toLowerCase();
            } else if (sortField === "buyMC_usd") {
              aValue = a.buyMC_usd;
              bValue = b.buyMC_usd;
            } else if (sortField === "curMC_usd") {
              aValue = a.currentMC_usd;
              bValue = b.currentMC_usd;
            }  else if (sortField === "cur_pnl") {
              aValue = a.revenue.profit_sol;
              bValue = b.revenue.profit_sol;
            } else if (sortField === "real_pnl") {
              aValue = a.real_Pnl.profit_sol;
              bValue = (b.real_Pnl.profit_sol);
            } else if (sortField === "unreal_pnl") {
              aValue = a.unReal_pnl.profit_sol;
              bValue = b.unReal_pnl.profit_sol;
            } else if (sortField === "fdv") {
              aValue = a.currentFDV_usd;
              bValue = b.currentFDV_usd;
            } else if (sortField === "holding") {
              aValue = a.holding;
              bValue = b.holding;
            } else if (sortField === "totalInvested") {
              aValue = a.buyAmount_sol;
              bValue = b.buyAmount_sol ;
            } else if (sortField === "selling_step") {
              aValue = a.sellingStep;
              bValue = b.sellingStep;
            }
            if (sortOrder === "desc") {
              if (typeof aValue === 'string' && typeof bValue === 'string') {
                return bValue.localeCompare(aValue);
              }
              return Number(bValue || 0) - Number(aValue || 0);
            } 
            if (typeof aValue === 'string' && typeof bValue === 'string') {
              return aValue.localeCompare(bValue);
            }
            return Number(aValue || 0) - Number(bValue || 0);
            
          })
        : [...filteredData].sort((a, b) => {
            let aValue, bValue;
            aValue = a.tokenCreateTime || 0;
            bValue = b.tokenCreateTime || 0;
            return bValue - aValue;
          });
    // Apply pagination
    const paginatedData = sortedData.slice(offset, offset + limit);
    const calcTable = getCalculatedTableData(totalData);
    res.json({
      calcTable: calcTable,
      data: paginatedData,
      total: zeroData.length,
      offset,
      limit,
    });
  } catch (error: any) {
    logger.error(`Error fetching assets data: ${error.message}`);
    res.status(500).json({ message: "Error fetching assets data" });
  }
});

router.get("/wallet", async (req, res) => {
  try {
    const solBalance = await getSolBananceFromWallet(wallet);
    const solPice = getCachedSolPrice();
    res.json({
      walletBal: solBalance,
      solPrice: solPice,
    });
  } catch (error: any) {
    logger.error(`Error fetching assets data: ${error.message}`);
    res.status(500).json({ message: "Error fetching assets data" });
  }
});

router.post("/selltoken", async (req, res) => {
  try {
    const { mint } = req.body;
    const request_user = getAuthorizedUser(req);

    logger.info(`[ POST ] /selltoken ${request_user} ${mint}`);

    const token = await getTokenByMint(mint);
    if (!token) {
      return res
        .status(400)
        .json({ message: "There is no this token in your wallet." });
    }

    const cur_tokenAmount = await getTokenBalance_decimal(
      wallet.publicKey.toBase58(),
      mint
    );
    if (cur_tokenAmount === 0) {
      return res
        .status(400)
        .json({ message: "There is no token balance in your wallet." });
    }
    const params: ISellSwapTmp = {
      mint,
      amount: cur_tokenAmount / 10 ** token.decimal,
      isSellAll: false,
      reason: "manualSell",
      risk_mode: token.isHighRisk ? "high" : "low",
      step: [0],
      decimal: token.decimal
    };
    try {
      const rlt = await sellTokenSwap(params);
      DBToken.updateOne({ mint }, { $set: { isManualSell: true } });
      if(rlt !== null) res.status(200).json({
        status: "successfully sold.",
      });
      else {
        res.status(400).json({
          status: "failed to sell.",
        });
      }
    } catch (error) {
      res.status(400).json({
        status: "failed to sell with error.",
      });
    }
    res.status(200).json({
      status: "successfully sold.",
    });
  } catch (error: any) {
    logger.error(`Error fetching assets data: ${error.message}`);
    res.status(500).json({ message: "Error fetching assets data" });
  }
});

router.post("/sellall", async (req, res) => {
  try {
    const request_user = getAuthorizedUser(req);

    logger.info(`[POST] /sellall from ${request_user}`);

    const tokens = await getWalletTokensList(wallet.publicKey);
    const tokensNonDecimal = await Promise.all(tokens.map(async (token) => {
      const dbToken = await getTokenByMint(token.mint);
      let decimal;
      if(dbToken) decimal = dbToken.decimal;
      else {
        const metaData = await metaplex.nfts().findByMint({ mintAddress: new PublicKey(token.mint) });
        decimal = metaData.mint.decimals || 6;
      }

      return {
        mint: token.mint,
        amount: token.amount / 10 ** decimal,
        decimal,
      };
    }));
    
    const BATCH_SIZE = 5;
    async function processBatch(tokens: typeof tokensNonDecimal) {
      let results: (string | null)[] = [];
      
      for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
        const tokenBatch = tokens.slice(i, i + BATCH_SIZE);
        const temp = await Promise.all(
          tokenBatch.map((token) => {
            const params: ISellSwapTmp = {
              mint: token.mint,
              amount: token.amount,
              isSellAll: true,
              reason: "manualSell",
              risk_mode: "low",
              step: [0],
              decimal: token.decimal
            };
            return sellTokenSwap(params);
          })
        );
        results.push(...temp);
        await sleepTime(1000);
      }
      return results;
    }

    // Initial processing
    let rlt = await processBatch(tokensNonDecimal);

    // Retry failed transactions once
    if (rlt.includes(null)) {
      const failedTokens = tokensNonDecimal.filter((_, index) => rlt[index] === null);
      const retryResults = await processBatch(failedTokens);
      
      // Merge retry results back into original results
      let retryIndex = 0;
      rlt = rlt.map(result => result === null ? retryResults[retryIndex++] : result);
    }
    if(rlt.includes(null)) {
      console.log("[ SellAll ] Failed to sell all tokens.");
      return res.status(400).json({ message: "sell all failed." });
    }

    await Promise.all([
      DBToken.collection.drop(),
      DBTxn.collection.drop(), 
      DBAlert.collection.drop(),
      DBPoolInfo.collection.drop()
    ]);
    // TokenAnalysis.clearCache();
    console.log("[ SellAll ] Successfully sold all tokens.");
    res.status(200).json({
      status: "successfully sold.",
    });
  } catch (error: any) {
    logger.error(
      `[GET] assets/sellall Error fetching assets data: ${error.message}`
    );
    res.status(500).json({ message: "Error fetching assets data" });
  }
});

router.get("/:mint", async (req, res) => {
  try {
    const { mint } = req.params;
    const tokenData = await getTokenDataforAssets(mint);
    const txData: ITxn[] = await DBTxn.find({ mint: mint }).sort({ swapTime: -1 });

    return res.status(200).json({
      success: true,
      data: {
        tokenData,
        txData,
      },
    });
  } catch (error) {
    logger.error(`Error fetching token data: ${error}`);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
});

export default router;
