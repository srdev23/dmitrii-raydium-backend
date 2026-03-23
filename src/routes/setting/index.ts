import { Router } from "express";
import logger from "../../logs/logger";
import { SniperBotConfig } from "../../service/db/botConfigClass";
import { isSniping } from "../../utils/utils";

const router = Router();

router.get("/main", async (req, res) => {
  try {
    const config = SniperBotConfig.getMainConfig();

    const data = {
      ...config,
      isSniping: isSniping(),
    };
    res.json(data);
  } catch (error: any) {
    logger.error(`Config fetch error: ${error.message}`);
    res.status(500).json({ message: "Error fetching configuration" });
  }
});

router.post("/main", async (req, res) => {
  try {
    const config = req.body;
    SniperBotConfig.setMainConfig(config);
    console.log(config);
    res.status(200).json({ message: "Configuration updated successfully" });
    console.log(SniperBotConfig.getMainConfig());
  } catch (error: any) {
    logger.error(`Config update error: ${error.message}`);
    res.status(500).json({ message: "Error updating configuration" });
  }
});

router.get("/buy", async (req, res) => {
  try {
    const config = SniperBotConfig.getBuyConfig();
    res.json(config);
  } catch (error: any) {
    logger.error(`Config fetch error: ${error.message}`);
    res.status(500).json({ message: "Error fetching configuration" });
  }
});

router.post("/buy", async (req, res) => {
  try {
    const config = req.body;
    console.log(config);
    SniperBotConfig.setBuyConfig(config);
    res.json({ message: "Configuration updated successfully" });
  } catch (error: any) {
    logger.error(`Config update error: ${error.message}`);
    res.status(500).json({ message: "Error updating configuration" });
  }
});

router.get("/sell", async (req, res) => {
  try {
    const config = SniperBotConfig.getSellConfig();
    res.json(config);
  } catch (error: any) {
    logger.error(`Config fetch error: ${error.message}`);
    res.status(500).json({ message: "Error fetching configuration" });
  }
});

router.post("/sell", async (req, res) => {
  try {
    const config = req.body;
    console.log(config);
    SniperBotConfig.setSellConfig(config);
    res.json({ message: "Configuration updated successfully" });
  } catch (error: any) {
    logger.error(`Config update error: ${error.message}`);
    res.status(500).json({ message: "Error updating configuration" });
  }
});

export default router;
