import mongoose, { Schema } from "mongoose";
import { Itoken } from "../utils/types";

const TokenSchema: Schema = new Schema({
  mint: {type: String, required:true},
  tokenName: {type: String, required:true},
  tokenSymbol: {type: String, required:true},
  tokenImage: {type: String, required:true},
  tokenCreateTime: {type: Number, required:true},
  poolId: {type: String, required:true},

  decimal: {type: Number, required:true},
  buyPrice_sol: {type: Number, required:true},
  buyTokenAmount: {type: Number, required:true},
  buyMC_usd: {type: Number, required:true},
  isManualSell: {type: Boolean, required:true},
  isHighRisk: {type: Boolean, required:true},
  initLQAmount: {type: Number, required:true},
});

export const DBToken = mongoose.model<Itoken>("Token", TokenSchema);
