import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { connection } from "./src/config";

(async () => {
    const mint = "2fGzUxrni6k7fFzydagpCiuoaGHw4ehTTP5aBSjEyfNj";
    const txn = await connection.getParsedTransaction("5MvzoRBT2zdFbme8Kjhf7Fn8njtYp2TnNrY3Ak2giiTcrc7RAs7FqNVpctD524LqyyU3ZFG4cfawM6iimJkhYzsr",
        { maxSupportedTransactionVersion: 0 },
      );
      
      if (
        txn &&
        txn.meta &&
        txn.meta.preTokenBalances &&
        txn.meta.postTokenBalances
      ) {
          
          const signer = txn.transaction.message.accountKeys
          .find(
            (key: any) => key.signer && key.writable && key.source === "transaction"
          )
          ?.pubkey.toBase58();

          const preTokenBal = txn.meta.preTokenBalances.find(tb => tb.mint === mint && tb.owner === signer)
          const preLPTokenBal = txn.meta.preTokenBalances.find(tb => tb.mint !== mint && tb.owner === signer
          );
          const postTokenBal = txn.meta.postTokenBalances.find(tb => tb.mint === mint && tb.owner === signer);
          const postLPTokenBal = txn.meta.postTokenBalances.find(tb => tb.mint !== mint && tb.owner === signer);
          const deltaTokenBal = (preTokenBal?.uiTokenAmount.uiAmount ?? 0) - (postTokenBal?.uiTokenAmount.uiAmount ?? 0);
          const lpTokenBal = (postLPTokenBal?.uiTokenAmount.uiAmount ?? 0) - (preLPTokenBal?.uiTokenAmount.uiAmount ?? 0);
          const lpDecimals = postLPTokenBal?.uiTokenAmount.decimals ?? 0;
          console.log("deltaTokenBal", deltaTokenBal);
          console.log("lpTokenBal", lpTokenBal);
          console.log("lpDecimals", lpDecimals);
          
          return Math.abs(deltaTokenBal);
        }
        return 0;
})()