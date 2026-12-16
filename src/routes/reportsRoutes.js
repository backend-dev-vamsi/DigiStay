import { Router } from "express";
import { getReportController } from "../controllers/reportsController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import tenantMiddleware from "../middleware/tenantMiddleware.js";

const reportRouter = Router();

reportRouter.use(authMiddleware, tenantMiddleware);

reportRouter.get("/", getReportController);



export default reportRouter;