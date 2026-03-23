import mongoose, { Schema } from 'mongoose';

const WorkingHoursSchema = new Schema({
  start: { type: String, required: true },
  end: { type: String, required: true },
  enabled: { type: Boolean, required: true }
});

const BuyConfigSchema = new Schema({
  minLiquidity: {
    value: { type: Number, required: true },
    enabled: { type: Boolean, required: true }
  },
  fdv: {
    min: { type: Number, required: true },
    max: { type: Number, required: true },
    enabled: { type: Boolean, required: true }
  },
  age: {
    start: { type: Number, required: true },
    end: { type: Number, required: true },
    enabled: { type: Boolean, required: true }
  },
  minHolders: {
    value: { type: Number, required: true },
    enabled: { type: Boolean, required: true }
  },
  lastMinuteTxns: {
    value: { type: Number, required: true },
    enabled: { type: Boolean, required: true }
  },
  maxGasPrice: {
    value: { type: Number, required: true },
    enabled: { type: Boolean, required: true }
  },
  slippage: {
    value: { type: Number, required: true },
    enabled: { type: Boolean, required: true }
  },
  jitoTipAmount: {
    value: { type: Number, required: true },
    enabled: { type: Boolean, required: true }
  },
  investmentPerToken: {
    value: { type: Number, required: true },
    enabled: { type: Boolean, required: true }
  },
  initLQAmount: { type: Number, required: true },
  buyHighRisk: { type: Boolean, required: true },
  
});

const SaleRuleSchema = new Schema({
  percent: { type: Number, required: true },
  revenue: { type: Number, required: true }
});

const SellConfigSchema = new Schema({
  isNotify: { type: Boolean, required: true },
  low: {
    saleRules: [SaleRuleSchema],
    exitPricePct: { type: Number, required: true },
    exitLQPct: {type: Number, required: true }
  },
  high: {
    saleRules: [SaleRuleSchema],
    exitPricePct: { type: Number, required: true },
    exitLQPct: {type: Number, required: true }
  }
});

const MainConfigSchema = new Schema({
  isRunning: { type: Boolean, required: true },
  workingHours: WorkingHoursSchema,
  buyIntervalTime: { type: Number, required: true },
  sellIntervalTime: { type: Number, required: true },
  isFeeInclude: { type: Boolean, required: true }
});

const BotSettingsSchema = new Schema({
  mainConfig: MainConfigSchema,
  buyConfig: BuyConfigSchema,
  sellConfig: SellConfigSchema,
  updatedAt: { type: Date, default: Date.now }
});

export const DBBotSetting = mongoose.model('BotSettings', BotSettingsSchema);
