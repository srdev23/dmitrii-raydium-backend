import { Router } from "express";
import { DBTxn } from "../../models/txn.model";
import { DBToken } from "../../models/token.model";
import { IAlertMsg, ITxn, ITxnRes } from "../../utils/types";
import {
  getUnreadAlerts,
  markAlertAsRead,
  markAllAlertsAsRead,
} from "../../service/db/alert";
import logger from "../../logs/logger";

const router = Router();

router.get("/", async (req, res) => {
  try {
    // url =>  /transactions/?limit=10&offset=0&start_date=1736367897317&end_date=1736402400000
    const limit = parseInt(req.query.limit as string) || 50;
    const offset = parseInt(req.query.offset as string) || 0;
    const search = (req.query.search as string) || "";
    const start_date = parseInt(req.query.start_date as string);
    const end_date = parseInt(req.query.end_date as string);
    const sortField = (req.query.sort_field as string) || "_id";
    const sortOrder = (req.query.sort_order as string) === 'asc' ? 1 : -1;
    const side = parseInt(req.query.side as string) || 0; //"ALL" | "BUY" | "SELL" | ""

    const conditions: any = {};

    if (start_date && end_date) {
      conditions.createdAt = {
        $gte: new Date(start_date),
        $lte: new Date(end_date)
      };
    }

    if (search) {
      conditions.$or = [
        { txHash: { $regex: search, $options: 'i' } },
        { mint: { $regex: search, $options: 'i' } }
      ];
    }

    if (side) {
      const swapTypes = [];
      if (side & 1) swapTypes.push("BUY");
      if (side & 2) swapTypes.push("SELL");
      if (side & 4) swapTypes.push("BURN");
    
      if (swapTypes.length > 0) {
        conditions.swap = { $in: swapTypes };
      }
    }
    

    const [total, txns, tokenData] = await Promise.all([
      DBTxn.countDocuments(conditions),
      DBTxn.find(conditions)
        .sort({ [sortField]: sortOrder })
        .skip(offset)
        .limit(limit),
      DBToken.find()
    ]);
    const tokenMap = new Map(tokenData.map(token => [token.mint, token]));

    const data:ITxnRes[] = txns.map((tx:ITxn) => ({
      txHash: tx.txHash,
      mint: tx.mint,
      swapTime: tx.swapTime,
      tokenName: tokenMap.get(tx.mint)?.tokenName || 'UNKNOWN',
      tokenSymbol: tokenMap.get(tx.mint)?.tokenSymbol || 'UNKNOWN',
      tokenImage: tokenMap.get(tx.mint)?.tokenImage || 'UNKNOWN',
      swapMC_usd: tx.swapMC_usd,
      buyMC_usd: tokenMap.get(tx.mint)?.buyMC_usd || 0,
      currentMC_usd: tx.swapMC_usd, // wrong
    
      swapPrice_sol: tx.swapPrice_sol,
      swapTokenAmount: tx.swapTokenAmount,
      swapAmount_sol: tx.swapAmount_sol,
      swapSolAmount: tx.swapAmount_sol,
      swapFee_sol: tx.swapFee_sol,
      swapProfit_sol: tx.swapProfit_sol,
      swapProfitPercent: tx.swapProfitPercent,
      
      swap: tx.swap,
      description: tx.description
    }));

    return res.json({
      total,
      offset,
      limit,
      sortField,
      sortOrder,
      data
    });

  } catch (error: any) {
    logger.error(`Error fetching tx data: ${error.message}`);
    return res.status(500).json({ message: "Error fetching tx data" });
  }
});

router.get("/getall", async (req, res) => {
  // for excel export
  try {
    const data = await DBTxn.find();
    res.json(data);
  } catch (error: any) {
    logger.error(`Error fetching tx data: ${error.message}`);
    res.status(500).json({ message: "Error fetching tx data" });
  }
});

router.get("/new-alerts", async (req, res) => {
  try {
    const alerts: IAlertMsg[] = await getUnreadAlerts();
    res.json(alerts);
  } catch (error: any) {
    logger.error(`Error fetching tx data: ${error.message}`);
    res.status(500).json({ message: "Error fetching tx data" });
  }
});

router.post("/mark-read", async (req, res) => {
  const { id } = req.body;
  const updatedAlert = await markAlertAsRead(id);
  res.json(updatedAlert);
});

router.post("/mark-all-read", async (req, res) => {
  const result = await markAllAlertsAsRead();
  res.json({ success: true, modifiedCount: result.modifiedCount });
});

export default router;
