import { DBTxn } from "../../models/txn.model";
import { ITxn } from "../../utils/types";

// Create new transaction
export const createTransaction = async (txnData: ITxn) => {
  const newTxn = new DBTxn(txnData);
  return await newTxn.save();
};

// Get all transactions sorted by newest first
export const getAllTransactions = async () => {
  return await DBTxn.find().sort({ _id: -1 });
};

// Get transactions by mint address
export const getTransactionsByMint = async (mint: string) => {
  return await DBTxn.find({ mint }).sort({ _id: -1 });
};

// Get transactions by swap type (BUY/SELL)
export const getTransactionsByType = async (swap: "BUY" | "SELL") => {
  return await DBTxn.find({ swap }).sort({ _id: -1 });
};

// Get transaction by hash
export const getTransactionByHash = async (txHash: string) => {
  return await DBTxn.findOne({ txHash });
};

// Delete transaction
export const deleteTransaction = async (txHash: string) => {
  return await DBTxn.findOneAndDelete({ txHash });
};

// Get transactions within date range
export const getTransactionsByDateRange = async (startDate: Date, endDate: Date) => {
  return await DBTxn.find({
    _id: {
      $gte: startDate,
      $lte: endDate
    }
  }).sort({ _id: -1 });
};
