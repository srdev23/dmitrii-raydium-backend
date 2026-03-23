import mongoose, { Schema } from "mongoose";
import { ITxn } from "../utils/types";

const TxnSchema: Schema = new Schema({
  txHash: { type: String, required: true },
  mint: { type: String, required: true },
  swap: { type: String, enum: ["BUY", "SELL", "BURN"], required: true },
  swapTime: { type: Number, required: true },
  swapPrice_sol: { type: Number, required: true },
  
  swapTokenAmount: { type: Number, required: true },
  swapAmount_sol: { type: Number, required: true },
  swapProfit_sol: { type: Number, required: true },
  swapProfitPercent: { type: Number, required: true },
  swapFee_sol: { type: Number, required: true },
  swapMC_usd: { type: Number, required: true }, 
  buyMC_usd: { type: Number, required: true },
  sol_price: { type: Number, required: true },
  description: { type: String, required: true },
});

export const DBTxn = mongoose.model<ITxn>("Txn", TxnSchema);
