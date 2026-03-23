import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { AccountLayout, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { connection, wallet } from "../../config";
import { getTokenByMint } from "../db/token";
import { SniperBotConfig } from "../db/botConfigClass";
import { getTransactionsByMint } from "../db/txn";
import { getCachedSolPrice } from "../sniper/getBlock";
import { TOTAL_SUPPLY } from "../../utils/constants";
import { ITokenAnalysisData, ITxn } from "../../utils/types";
import { getCSupplyfromMint, getTokenBalance_decimal, getTokenPrice_sol } from "../../utils/utils";
import logger from "../../logs/logger";
import { DBTxn } from "../../models/txn.model";


export async function getWalletTokensList(walletAddress: PublicKey) {
  const tokenAccounts = await connection.getTokenAccountsByOwner(
    walletAddress,
    {
      programId: TOKEN_PROGRAM_ID,
    }
  );

  const tokens = tokenAccounts.value.map((ta) => {
    const accountData = AccountLayout.decode(ta.account.data);
    return {
      mint: accountData.mint.toBase58(),
      amount: Number(accountData.amount),
    };
  });
  return tokens;
}

/*
│ (index) │ mint                                           │ amount     │
├─────────┼────────────────────────────────────────────────┼────────────┤
│ 0       │ 'D3cyNBRdYpKwbXUjaf37v7sDC3sRBxgy1rpyek5qpump' │ 357.666547 │
│ 1       │ '4QFtsuiTQHug2b5ZxsTUUrn1N1nf63s1j2157oeypump' │ 357.666547 │
*/

export const getSolBananceFromWallet = async (wallet: Keypair) => {
  try {
    const walletAddress = wallet.publicKey.toBase58();
    const pubKey = new PublicKey(walletAddress);
    const solBalance = await connection.getBalance(pubKey);
    return solBalance / LAMPORTS_PER_SOL;
  } catch (error) {
    logger.error("getSolBananceFromWallet error" + error);
    return 0;
  }
};

export const getTotalTokenDataforAssets = async (): Promise<
  ITokenAnalysisData[]
> => {
  const tokens = await getWalletTokensList(wallet.publicKey); // mint, amount
  if (!tokens) return [];

  const rlt = await Promise.all(
    tokens.map((token) => getTokenDataforAssets(token.mint))
  );
  const rlt2 = rlt.filter((item): item is ITokenAnalysisData => item !== null);
  return rlt2;
};

export const getTokenDataforAssets = async (
  mint: string
): Promise<ITokenAnalysisData | null> => {
  try {
    const tokenPromise = getTokenByMint(mint);
    const token = await tokenPromise;
    
    const [tokenTxns, _, currentTokenAmountWithDeciaml, cSupplyRaw] = await Promise.all([
      getTransactionsByMint(mint),
      tokenPromise,
      getTokenBalance_decimal(wallet.publicKey.toBase58(), mint),
      getCSupplyfromMint(mint)
    ]);
    
    const cSupply = cSupplyRaw / 10 ** (token?.decimal || 6);
    
    const sellTxns:ITxn[] = await DBTxn.find({mint:mint, swap: "SELL" }).sort({ swapTime: -1 });
    const buyTxns:ITxn[] = tokenTxns.filter((txn) => txn.swap === "BUY");
    const buyTxn = buyTxns[0];
    const isFeeInclude = SniperBotConfig.getIsFeeInclude();
    let totalFee_sol = 0;
    let totalSoldTokenAmount = 0;
    let totalSoldAmount_sol = 0;
    
    if(!token) return null;

    const currentTokenAmount = currentTokenAmountWithDeciaml / 10 ** token.decimal;

    let currentPrice_sol = 0;
    if(currentTokenAmount === 0) currentPrice_sol = Number(sellTxns[0]?.swapPrice_sol);
    else currentPrice_sol = await getTokenPrice_sol(mint, token.decimal); //
    // console.log("currentPrice_sol", currentPrice_sol);

    for(const txn of tokenTxns) {
      totalFee_sol += txn.swapFee_sol;
      if(txn.swap === "SELL" || txn.swap === "BURN") {
        const fee_sol = isFeeInclude ? txn.swapFee_sol : 0;
        totalSoldTokenAmount += txn.swapTokenAmount;
        totalSoldAmount_sol += (txn.swapAmount_sol - fee_sol);
      }
    }
    const buyPrice_sol_pnl = (buyTxn.swapAmount_sol + (isFeeInclude ? buyTxn.swapFee_sol : 0)) / buyTxn.swapTokenAmount;
    const real_pnl_sol = totalSoldAmount_sol - (buyPrice_sol_pnl * totalSoldTokenAmount);
    const real_pnl_percent = (totalSoldAmount_sol / (buyTxn.swapAmount_sol + (isFeeInclude ? buyTxn.swapFee_sol : 0))) * 100 - 100;

    const unReal_pnl_sol = (currentPrice_sol - token.buyPrice_sol) * currentTokenAmount;
    const unReal_pnl_percent = (currentPrice_sol / token.buyPrice_sol) * 100 - 100;

    const revenue_sol = real_pnl_sol + unReal_pnl_sol;
    const total_invested_sol = token.buyPrice_sol * token.buyTokenAmount
    let revenue_percent;
    if(currentTokenAmount === 0) {
      revenue_percent = sellTxns[0]?.swapProfitPercent || 0; // show last txn profit percent
    } else {
      revenue_percent = (real_pnl_sol) / total_invested_sol * 100 - 100;
    }

    const isHighRisk = token.isHighRisk;

    return {
      mint: mint,
      tokenName: token.tokenName,
      tokenSymbol: token.tokenSymbol,
      tokenImage: token.tokenImage,
      tokenCreateTime: buyTxn.swapTime,
      poolId: token.poolId,
      decimal: token.decimal,
    
      buyTokenAmount: token.buyTokenAmount,
      buyAmount_sol: buyTxn.swapAmount_sol,
      buyPrice_sol: token.buyPrice_sol,
      buyMC_usd: token.buyMC_usd,
    
      currentTokenAmount: currentTokenAmount,
      currentPrice_sol: currentPrice_sol,
      currentMC_usd: currentPrice_sol * TOTAL_SUPPLY * getCachedSolPrice(),
      currentFDV_usd: currentPrice_sol * cSupply * getCachedSolPrice(),
    
      revenue: {
        profit_sol: revenue_sol,
        percent: revenue_percent,
        totalPct: revenue_sol / total_invested_sol * 100,
      },
      real_Pnl: {
        profit_sol: real_pnl_sol,
        percent: real_pnl_percent,
      },
      unReal_pnl: {
        profit_sol: unReal_pnl_sol,
        percent: unReal_pnl_percent,
      },
      holding: {
        tokenAmount: currentTokenAmount,
        amount_sol: Number((currentTokenAmount * currentPrice_sol)),
      },
    
      sellingStep: sellTxns.length,
      totalFee_sol: totalFee_sol,
      isHighRisk: isHighRisk,
    };
  } catch (error:any) {
    logger.info("getTokenDataforAssets error" + error.message);
    return null;
  }

};

export const getCalculatedTableData = (tokens: ITokenAnalysisData[]) => {
  if (!tokens || tokens.length === 0)
    return {
      totalInvested: 0,
      totalProfit: 0,
      realProfit: 0,
      unRealProfit: 0,
      totalTickers: 0,
      successTickers: 0,
      totalFeePaid: 0,
    };
  let totalProfit = 0;
  let realProfit = 0;
  let unRealProfit = 0;
  let totalInvested = 0;
  let totalTickers = tokens.length;
  let successTickers = 0;
  let totalFeePaid = 0;
  for (const token of tokens) {
    realProfit += token.real_Pnl.profit_sol || 0;
    unRealProfit += token.unReal_pnl.profit_sol || 0;
    totalInvested += token.buyAmount_sol || 0;
    successTickers += (token.real_Pnl.profit_sol || 0) > 0 ? 1 : 0;
    totalFeePaid += token.totalFee_sol || 0;
  }
  const isFeeInclude = SniperBotConfig.getIsFeeInclude();
  totalProfit = realProfit + unRealProfit - (isFeeInclude ? totalFeePaid : 0);
  const totalProfitPct =  totalProfit / totalInvested * 100;
  return {
    totalInvested,

    totalProfit,
    totalProfitPct,

    realProfit,
    unRealProfit,
    totalTickers,
    successTickers,
    totalFeePaid,
  };
};
