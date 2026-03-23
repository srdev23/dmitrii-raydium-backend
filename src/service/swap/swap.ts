import { VersionedTransaction } from "@solana/web3.js";
import { connection, wallet } from "../../config";
import { JitoBundleService } from "./jito/jito";
import { raydiumSwap } from "./raydium/raydiumSwap";
import { setIsBurnTxn } from "../sniper/sellService";
import { ISwapHashResponse, SwapParam } from "../../utils/types";
import { getSwapAmountByTxHash, isSniping, simulateTxn } from "../../utils/utils";
import { getLastValidBlockhash, getLastValidBlockHeight } from "../sniper/getBlock";
//----------------------- Txn confirm -----------------------//  
async function confirmVtxn(txn: VersionedTransaction, blockhash: string, lastValidBlockHeight: number) {
  const rawTxn = txn.serialize();
  const jitoBundleInstance = new JitoBundleService();
  const txHash = await jitoBundleInstance.sendTransaction(rawTxn);
  const txRlt = await connection.confirmTransaction({
    blockhash,
    lastValidBlockHeight,
    signature: txHash,
  });
  
  if (txRlt.value.err) return null;
  return { txHash };
}

//----------------------- Swap -----------------------//
export const swap = async (
  swapParam: SwapParam
): Promise<ISwapHashResponse | null> => {
  try {

    let vTxn;
    let inAmount = 0; // without decimals
    let outAmount = 0; // without decimals
    let price = 0;
//----------------------- token swap -----------------------//
    const ray_t = Date.now();
    const swapResponse = await raydiumSwap(swapParam);
    console.log(`raydiumSwap: ${Date.now() - ray_t}ms`);
    if (!swapResponse) return null;

    vTxn = swapResponse.vTxn;
    inAmount = swapResponse.inAmount;
    outAmount = swapResponse.outAmount;

    if (!vTxn) return null;
    vTxn.sign([wallet]);
    const blockhash = getLastValidBlockhash();
    const lastValidBlockHeight = getLastValidBlockHeight();
    if (swapParam.is_buy && !isSniping()) return null; // bot turn off
    await simulateTxn(vTxn);
    // console.log(`swap: ${JSON.stringify(swapResponse)}`, Date.now());
    // return null;
    console.log("sent txn:", swapParam.mint, Date.now());
    const result = await confirmVtxn(vTxn, blockhash, lastValidBlockHeight);
    console.log("confirmed txn:", swapParam.mint, Date.now());
    if (!result) return null;

    const { txHash } = result;
    if(swapResponse.isBurnTxn) setIsBurnTxn(txHash);

    const swapAmount = await getSwapAmountByTxHash(txHash, swapParam.decimal);
    if(!swapAmount) return null;
    if(swapParam.is_buy) {
      inAmount = swapAmount?.wsolamount
      outAmount = swapAmount?.tokenamount
      price = inAmount / outAmount;
    } 
    if(!swapParam.is_buy && !swapParam.isSellAll) {
      inAmount = swapAmount?.tokenamount
      outAmount = swapAmount?.wsolamount
      price = outAmount / inAmount;
    }
    return { txHash, price, inAmount, outAmount };

  } catch (e: any) {
    return null;
  }
};
