import { DBToken } from "../../models/token.model";
import { Itoken } from "../../utils/types";

// Create new token
export const createToken = async (tokenData: Itoken) => {
  const newToken = new DBToken(tokenData);
  return await newToken.save();
};

// Get all tokens sorted by creation time
export const getAllTokens = async () => {
  return await DBToken.find().sort({ tokenCreateTime: -1 });
};

// Get token by mint address
export const getTokenByMint = async (mint: string) => {
  return await DBToken.findOne({ mint });
};

// Delete token
export const deleteToken = async (id: string) => {
  return await DBToken.findByIdAndDelete(id);
};

// Update token
export const updateToken = async (mint: string, tokenData: Partial<Itoken>) => {
  return await DBToken.findOneAndUpdate(
    { mint },
    tokenData,
    { new: true }
  );
};
