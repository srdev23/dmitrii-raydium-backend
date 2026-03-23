import express, { Express } from "express";
import mongoose from "mongoose";
import cors from "cors";
import { validateJWT } from "./middleware/auth";
import routes from "./routes";
import logger from "./logs/logger";
import { config, START_TXT, wallet } from "./config";
import { sniperService } from "./service/sniper/sniperService";
import { sellMonitorService } from "./service/sniper/sellService";
import { exit } from "process";

const server: Express = express();

server.use(cors());
server.use(express.json());

server.use((req, res, next) => {
  const authPaths = ["sendcode", "login", "register", "logout"];

  if (
    req.path.includes(`/api/${config.apiVersion}/auth/`) &&
    authPaths.some((path) => req.path.endsWith(path))
  ) {
    return next();
  }
  validateJWT(req, res, next);
});



server.use(`/api/${config.apiVersion}`, routes);

server.listen(config.serverPort, () => {
  /********* db **************/
  mongoose
  .connect(config.mongoUri)
  .then(() => {
    logger.info(START_TXT.db);
  })
  .catch((error) => {
    logger.critical(`MongoDB connection error: ${error.message}`);
    exit(1);
  });
  logger.clearLogs();
  logger.info(`${START_TXT.server} ${config.serverPort}`);
  sniperService();
  sellMonitorService();
});

process.on("uncaughtException", (error) => {
  logger.critical(`Uncaught Exception: ${error.message}`);
});
