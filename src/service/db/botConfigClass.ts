import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { DBBotSetting } from "../../models/botsetting.model";
import { BotSettings } from "../../utils/types";

class BotConfigClass {
  private static memoryCache: any = null;

  // Main settings
  private mainConfig = {
    isRunning: false,
    workingHours: {
      start: "05:00",
      end: "21:30",
      enabled: true,
    },
    buyIntervalTime: 20,
    sellIntervalTime: 2,
    isFeeInclude: true,
  };

  // Buy settings
  private buyConfig = {
    minLiquidity: {
      value: 1000,
      enabled: false,
    },
    fdv: {
      min: 8000,
      max: 15000,
      enabled: false,
    },
    age: {
      start: 0,
      end: 10,
      enabled: true,
    },
    minHolders: {
      value: 10,
      enabled: true,
    },
    lastMinuteTxns: {
      value: 5,
      enabled: false,
    },
    maxGasPrice: {
      value: 0.00001,
      enabled: true,
    },
    slippage: {
      value: 100,
      enabled: true,
    },
    jitoTipAmount: {
      value: 0.0001,
      enabled: true,
    },
    investmentPerToken: {
      value: 0.000_01,
      enabled: true,
    },
    initLQAmount: 70, // high risk < initLQAmount <= low risk
    buyHighRisk: false,
  };

  // Sell settings
  private sellConfig = {
    isNotify: true,
    low: {
      saleRules: [
        { percent: 50, revenue: 100 },
        { percent: 30, revenue: 300 },
        { percent: 19, revenue: 500 },
        { percent: 1, revenue: 800 },
      ],
      exitPricePct: 40,
      exitLQPct: 20
    },
    high: {
      saleRules: [
        { percent: 50, revenue: 20 },
        { percent: 30, revenue: 50 },
        { percent: 19, revenue: 70 },
        { percent: 1, revenue: 100 },
      ],
      exitPricePct: 20,
      exitLQPct: 10
    },
  };

  constructor() {
    this.initializeSettings();
  }

  private async initializeSettings() {
    const dbSettings =
      (await DBBotSetting.findOne().lean()) as BotSettings | null;
    if (dbSettings) {
      BotConfigClass.memoryCache = {
        mainConfig: dbSettings.mainConfig,
        buyConfig: dbSettings.buyConfig,
        sellConfig: dbSettings.sellConfig,
      };
      this.mainConfig = dbSettings.mainConfig;
      this.buyConfig = dbSettings.buyConfig;
      this.sellConfig = dbSettings.sellConfig;
    } else {
      BotConfigClass.memoryCache = {
        mainConfig: this.mainConfig,
        buyConfig: this.buyConfig,
        sellConfig: this.sellConfig,
      };
      await this.saveSettings();
    }
  }

  private async saveSettings() {
    const settings = {
      mainConfig: this.mainConfig,
      buyConfig: this.buyConfig,
      sellConfig: this.sellConfig,
      updatedAt: new Date(),
    };

    await DBBotSetting.updateOne({}, { $set: settings }, { upsert: true });
    BotConfigClass.memoryCache = settings;
  }

  // Getter methods
  getIsRunning(): boolean {
    return this.mainConfig.isRunning;
  }

  getWorkingHours() {
    return this.mainConfig.workingHours;
  }

  getBuyIntervalTime(): number {
    return this.mainConfig.buyIntervalTime * 1000;
  }

  getSellIntervalTime(): number {
    return this.mainConfig.sellIntervalTime * 1000;
  }

  getJitoTipAmountforBuy(): number {
    return this.buyConfig.jitoTipAmount.value * LAMPORTS_PER_SOL;
  }

  getIsFeeInclude(): boolean {
    return this.mainConfig.isFeeInclude;
  }

  getIsAlertEnabled(): boolean {
    return this.sellConfig.isNotify;
  }

  getMainConfig() {
    return { ...this.mainConfig };
  }

  getBuyConfig() {
    return { ...this.buyConfig };
  }

  getSellConfig() {
    return { ...this.sellConfig };
  }

  getSettings() {
    return BotConfigClass.memoryCache;
  }

  // Setter methods
  async setMainConfig(config: any): Promise<void> {
    this.mainConfig = { ...this.mainConfig, ...config };
    await this.saveSettings();
  }

  async setBuyConfig(config: any): Promise<void> {
    this.buyConfig = { ...this.buyConfig, ...config };
    await this.saveSettings();
  }

  async setSellConfig(config: any): Promise<void> {
    this.sellConfig = { ...this.sellConfig, ...config };
    await this.saveSettings();
  }
}

export const SniperBotConfig = new BotConfigClass();
