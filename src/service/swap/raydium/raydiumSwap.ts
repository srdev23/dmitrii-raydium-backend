import { NATIVE_MINT, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import {
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  jsonInfo2PoolKeys,
  Liquidity,
  LiquidityPoolKeys,
  Percent,
  Token,
  TokenAmount,
} from "@raydium-io/raydium-sdk";
import { BN } from "bn.js";
import { tokenClose } from "../tokenClose";
import { JitoAccounts } from "../jito/jito";
import { formatAmmKeysById } from "./formatAmmByKeyId";
import { connection, wallet } from "../../../config";
import { calculateReserves, getWalletTokenAccount } from "../../../utils/utils";
import { getLastValidBlockhash } from "../../sniper/getBlock";
import { getPoolKeyMap, setPoolKeyMap } from "../../sniper/sellService";
import { ISwapTxResponse, SwapParam } from "../../../utils/types";

export const WSOL_TOKEN = new Token(
  TOKEN_PROGRAM_ID,
  NATIVE_MINT,
  9,
  "WSOL",
  "WSOL"
);

export const raydiumSwap = async (
  swapParam: SwapParam
): Promise<ISwapTxResponse | null> => {
  try {
    const { mint, amount, slippage, tip, is_buy, poolId, decimal, isSellAll } = swapParam;
    const slippageP = new Percent(slippage, 100);
    const MINT_TOKEN = new Token(TOKEN_PROGRAM_ID, mint, decimal);
    const inputToken = is_buy ? WSOL_TOKEN : MINT_TOKEN;
    const outputToken = is_buy ? MINT_TOKEN : WSOL_TOKEN;
    const inDecimal = is_buy ? 9 : decimal;
    const inAmount = Number((amount * 10 ** inDecimal).toFixed(0));

    const inputTokenAmount = new TokenAmount(inputToken, inAmount);
    const walletTokenAccounts = await getWalletTokenAccount();
    // -------- pre-action: get pool info --------
    let poolKeys = getPoolKeyMap(mint);

    if (!poolKeys) {
      const targetPoolInfo = await formatAmmKeysById(poolId);

      if (!targetPoolInfo) return null;
      poolKeys = jsonInfo2PoolKeys(targetPoolInfo) as LiquidityPoolKeys;
      if(!poolKeys) return null;
      setPoolKeyMap(mint, poolKeys);
    }
    // const txHash = txHashMap.get(mint);

    // -------- step 1: coumpute amount out --------
    let poolInfo;
    if(swapParam.initialPoolInfo){
      const status = new BN(1); // this isn't used so just send back a default value
      const lpDecimals = poolKeys.lpDecimals;
      // const lpSupply = new BN(await getTokenAmount(poolKeys.lpVault, connection));
      const lpSupply = new BN(1);// this isn't used so just send back a default value
      const startTime = new BN(0); // this isn't used so just send back a default value
      const wsolReserve = new BN(swapParam.initialPoolInfo?.wsolReserve * LAMPORTS_PER_SOL);
      const tokenReserve = new BN(swapParam.initialPoolInfo?.tokenReserve * 10 ** decimal);

      const baseReserve = swapParam.initialPoolInfo?.baseMint === NATIVE_MINT.toBase58() ? wsolReserve : tokenReserve;
      const quoteReserve = swapParam.initialPoolInfo?.baseMint === NATIVE_MINT.toBase58() ? tokenReserve : wsolReserve;
      poolInfo = {
        status,
        baseDecimals: poolKeys.baseDecimals,
        quoteDecimals: poolKeys.quoteDecimals,
        lpDecimals,
        baseReserve,
        quoteReserve,
        lpSupply: lpSupply.div(new BN(10).pow(new BN(lpDecimals))),
        startTime,
      }
      console.log("wsol", wsolReserve.toNumber());
      console.log("token", tokenReserve.toNumber());
    }else   
      poolInfo = await calculateReserves(poolKeys);
    

    const {
      amountOut,
      minAmountOut,
      currentPrice: sellPrice,
    } = Liquidity.computeAmountOut({
      poolKeys,
      poolInfo,
      amountIn: inputTokenAmount,
      currencyOut: outputToken,
      slippage: slippageP,
    });

    const {
      amountIn,
      maxAmountIn,
      currentPrice: buyPrice,
    } = Liquidity.computeAmountIn({
      poolKeys: poolKeys,
      poolInfo,
      amountOut,
      currencyIn: inputToken,
      slippage: slippageP,
    });

    console.log("maxAmountIn", Number(maxAmountIn.numerator) / Number(maxAmountIn.denominator));

    const currentPrice = is_buy ? buyPrice : sellPrice;
    let price = 0;
    const decimalsDiff = currentPrice.baseCurrency.decimals - currentPrice.quoteCurrency.decimals;
    if ((currentPrice.baseCurrency as Token).mint.equals(NATIVE_MINT)) {
      price = currentPrice.denominator.mul(new BN(LAMPORTS_PER_SOL)).div(currentPrice.numerator).toNumber() / 10 ** decimalsDiff / LAMPORTS_PER_SOL;
    } else {
      price = currentPrice.numerator.mul(new BN(LAMPORTS_PER_SOL)).div(currentPrice.denominator).toNumber() * 10 ** decimalsDiff / LAMPORTS_PER_SOL;      
    }

    // if sol out amount is too small, token burn
    const _tmpMinAmt = minAmountOut.numerator.mul(new BN(1000_000_000)).div(minAmountOut.denominator).toNumber() / 1000_000_000;
    let wSolReserveAmount = poolKeys.baseMint.equals(NATIVE_MINT) ? poolInfo.baseReserve : poolInfo.quoteReserve;
    const wSolNum = wSolReserveAmount.toNumber() / LAMPORTS_PER_SOL;
    if((wSolNum <= 0.05 || _tmpMinAmt <= 0.000_000_001) && is_buy === false) {
      const vTxn = await tokenClose(mint, inAmount, isSellAll, decimal);
      const outAmount = amountOut.numerator.mul(new BN(LAMPORTS_PER_SOL)).div(amountOut.denominator).toNumber() / LAMPORTS_PER_SOL;
      if(!vTxn) return null;
      return {
        vTxn: vTxn,
        inAmount: inAmount / 10 ** inDecimal,
        outAmount: outAmount,
        price,
        isBurnTxn: true
      }
    }
    // -------- step 2: create instructions by SDK function --------

    let swapIns: any[] = [];
    if(is_buy) {

      const { innerTransactions: buyTxn } =
      await Liquidity.makeSwapInstructionSimple({
        connection,
        poolKeys,
        userKeys: {
          tokenAccounts: walletTokenAccounts,
          owner: wallet.publicKey,
        },
        amountIn: maxAmountIn,
        amountOut: amountOut,
        fixedSide: "out",
        makeTxVersion: 0,
      });
      swapIns = buyTxn;
    } else{
      
    const wsolOutAmount = new TokenAmount(WSOL_TOKEN, 1); // fix slippage err
    const { innerTransactions: sellTxn } =
      await Liquidity.makeSwapInstructionSimple({
        connection,
        poolKeys,
        userKeys: {
          tokenAccounts: walletTokenAccounts,
          owner: wallet.publicKey,
        },
        amountIn: inputTokenAmount,
        amountOut: wsolOutAmount,
        fixedSide: "in",
        makeTxVersion: 0,
      });
      swapIns = sellTxn;
    }

    const feeInstructions = SystemProgram.transfer({
      fromPubkey: wallet.publicKey,
      toPubkey: new PublicKey(JitoAccounts[0]),
      lamports: tip * LAMPORTS_PER_SOL,
    });
    const instructions: TransactionInstruction[] = [];
    instructions.push(
      ...swapIns.flatMap((tx: any) => tx.instructions),
      feeInstructions
    );
    const blockhash = getLastValidBlockhash();
    if (!blockhash) {
      throw new Error("Failed to retrieve blockhash from cache");
    }
    const messageV0 = new TransactionMessage({
      payerKey: wallet.publicKey,
      recentBlockhash: blockhash,
      instructions,
    }).compileToV0Message();

    const outAmount = amountOut.numerator.mul(new BN(LAMPORTS_PER_SOL)).div(amountOut.denominator).toNumber() / LAMPORTS_PER_SOL;

    return {
      vTxn: new VersionedTransaction(messageV0),
      inAmount: inAmount / 10 ** inDecimal,
      outAmount: outAmount,
      price,
    };
  } catch (error) {
    console.log("[ swap] raydium swap function", error);
    return null;
  }
};
