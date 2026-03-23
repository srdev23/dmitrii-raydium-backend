import { LiquidityPoolKeys } from "@raydium-io/raydium-sdk";
import { PublicKey, VersionedTransaction } from "@solana/web3.js";

export type SwapParam = {
  mint: string;
  amount: number; // no decimals
  tip: number; // no decimals
  slippage: number; // 0.1 ~ 100
  is_buy: boolean;
  isSellAll: boolean;
  poolId: string;
  decimal: number;
  initialPoolInfo?: InitialPoolInfo
};

export type InitialPoolInfo = {
  mint: string,
  poolId: string,
  baseMint: string,
  quoteMint: string,
  totalSupply: number,
  wsolReserve: number,
  tokenReserve: number,
  lpReserve: number,
  lpDecimals: number,
  baseDecimals: number,
  created_timestamp: number
}

export type IMonitor = {
  isMonitor: boolean;
  poolKeys?: LiquidityPoolKeys;
}

export type BuyInsParam = {
  mint: PublicKey;
  owner: PublicKey;
  bondingCurve: PublicKey;
  associatedBondingCurve: PublicKey;
  maxSol: number;
  splOut: number;
};

export type SellInsParam = {
  mint: PublicKey;
  owner: PublicKey;
  bondingCurve: PublicKey;
  associatedBondingCurve: PublicKey;
  splIn: number;
};


export interface ITxntmpData {
  is_buy: boolean;
  txHash: string;
  
  mint: string;
  swapPrice_sol: number;
  swapTokenAmount: number;
  swapAmount_sol: number;
  swapFee_sol: number;
  swapMC_usd: number;
  swapProfit_sol: number;
  swapProfitPercent: number;
  poolId: string;
  
  isHighRisk: boolean;

  description: string;
  decimal?: number;
}

export interface ISwapTxResponse {
  vTxn: VersionedTransaction;
  inAmount: number;
  outAmount: number;
  price?: number;
  isBurnTxn?: boolean;
}

export interface ISwapHashResponse {
  txHash: string | null;
  price: number;
  inAmount: number;
  outAmount: number;
}


export interface IAlertMsg {
  imageUrl: string;
  title: string;
  content: string;
  link: string;
  time: number;
  isRead: boolean;
}

export interface IDexScreenerResponse {
  chainId: string;
  dexId: string;
  url: string;
  pairAddress: string;
  baseToken: {
    address: string;
    name: string;
    symbol: string;
  };
  quoteToken: {
    address: string;
    name: string;
    symbol: string;
  };
  priceNative: string;
  priceUsd: string;
  txns: {
    m5: {
      buys: number;
      sells: number;
    };
    h1: {
      buys: number;
      sells: number;
    };
    h6: {
      buys: number;
      sells: number;
    };
    h24: {
      buys: number;
      sells: number;
    };
  };
  volume: {
    h24: number;
    h6: number;
    h1: number;
    m5: number;
  };
  priceChange: {
    m5: number;
    h1: number;
    h6: number;
    h24: number;
  };
  fdv: number;
  marketCap: number;
  pairCreatedAt: number;
}

interface MainConfig {
  isRunning: boolean;
  workingHours: {
    start: string;
    end: string;
    enabled: boolean;
  };
  buyIntervalTime: number;
  sellIntervalTime: number;
  isFeeInclude: boolean
}

interface BuyConfig {
  minLiquidity: {
    value: number;
    enabled: boolean;
  };
  fdv: {
    min: number;
    max: number;
    enabled: boolean;
  };
  age: {
    start: number;
    end: number;
    enabled: boolean;
  };
  minHolders: {
    value: number;
    enabled: boolean;
  };
  lastMinuteTxns: {
    value: number;
    enabled: boolean;
  };
  maxGasPrice: {
    value: number;
    enabled: boolean;
  };
  slippage: {
    value: number;
    enabled: boolean;
  };
  jitoTipAmount: {
    value: number;
    enabled: boolean;
  };
  investmentPerToken: {
    value: number;
    enabled: boolean;
  };
  initLQAmount: number;
  buyHighRisk: boolean;
}

interface SaleRule {
  percent: number;
  revenue: number;
}

interface SellConfig {
  isNotify: boolean;
  low: {
    saleRules: SaleRule[];
    exitPricePct: number;
    exitLQPct: number;
  };
  high: {
    saleRules: SaleRule[];
    exitPricePct: number;
    exitLQPct: number;
  };
}

export interface BotSettings {
  mainConfig: MainConfig;
  buyConfig: BuyConfig;
  sellConfig: SellConfig;
  updatedAt: Date;
}

export interface ITokenAnalysisData {
  mint: string;
  tokenName?: string;
  tokenSymbol?: string;
  tokenImage?: string;
  tokenCreateTime?: number;
  poolId?: string;
  decimal?: number;

  buyTokenAmount?: number;
  buyAmount_sol?: number;
  buyPrice_sol?: number;
  buyMC_usd?: number; // buyMC_usd

  currentTokenAmount?: number;
  currentPrice_sol?: number;
  currentMC_usd?: number;
  currentFDV_usd?: number;

  revenue: {
    profit_sol?: number;
    percent?: number;
    totalPct? :number;
  };
  real_Pnl: {
    profit_sol?: number;
    percent?: number;
  };
  unReal_pnl: {
    profit_sol?: number;
    percent?: number;
  };
  holding: {
    tokenAmount?: number;
    amount_sol?: number;
  };

  sellingStep?: number;
  totalFee_sol?: number;
  isHighRisk?: boolean;
}
export interface Itoken {
  mint: string;
  tokenName: string;
  tokenSymbol: string;
  tokenImage: string;
  tokenCreateTime: number;
  poolId: string;

  decimal: number;
  buyPrice_sol: number;
  buyTokenAmount: number;
  buyMC_usd: number;

  isManualSell: boolean;
  isHighRisk: boolean;
  initLQAmount: number;
}

export interface ITxn {
  txHash: string;
  mint: string;
  swap: "BUY" | "SELL" | "BURN";
  swapTime: number;
  swapPrice_sol: number;
  swapTokenAmount: number;
  swapAmount_sol: number;
  swapProfit_sol: number;
  swapProfitPercent: number;
  swapFee_sol: number;
  
  swapMC_usd: number;
  buyMC_usd: number;

  sol_price: number;
  description: string;
}

export interface ITokenMetaData {
  tokenName: string;
  tokenSymbol: string;
  tokenImage: string;
}

export interface ISellSwapTmp {
  mint:string;
  amount: number;
  isSellAll: boolean;
  reason: "lowPrice" | "timeExceed" | "manualSell" | "burnAmtChange" | "sellStep" | "lowLiquidity";
  step: number[];
  risk_mode: "low" | "high",
  decimal: number
}

export interface ITxnRes {
  txHash: string;
  mint: string;
  swapTime: number;
  tokenName: string;
  tokenSymbol: string;
  tokenImage: string;
  swapMC_usd: number;
  buyMC_usd: number;
  currentMC_usd: number;

  swapPrice_sol: number;
  swapTokenAmount: number;
  swapAmount_sol:number;
  swapSolAmount: number;
  swapFee_sol: number;
  swapProfit_sol: number;
  swapProfitPercent: number;
  
  swap: "BUY" | "SELL" | "BURN";
  description: string;
}

export interface ITokenCurrency {
  price_sol: number;
  mc_usd: number;
  lqAmount_sol: number;
  decimal: number;
}

