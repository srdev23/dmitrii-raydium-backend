import { Router } from "express";
import authRoutes from "./auth";
import assetsRoutes from "./assets";
import settingRoutes from "./setting";
import transactionRoutes from "./transactions";
import logs from "./logs";

const router = Router();

router.use("/auth", authRoutes);
router.use("/assets", assetsRoutes);
router.use("/setting", settingRoutes);
router.use("/tx", transactionRoutes);
router.use("/logs", logs);

export default router;
