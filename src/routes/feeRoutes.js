import { Router } from "express";
import { collectFee,getAllFees,getPaymentHistory } from "../controllers/feeController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import checkRole from "../middleware/roleMiddleware.js";
import tenantMiddleware from "../middleware/tenantMiddleware.js";

const feeRouter = Router();

feeRouter.use(authMiddleware, tenantMiddleware);

feeRouter.post("/collect", checkRole("ADMIN"), collectFee);
feeRouter.get("/", checkRole("ADMIN"), getAllFees);
feeRouter.get("/payments", checkRole("ADMIN"), getPaymentHistory);

export default feeRouter;    
