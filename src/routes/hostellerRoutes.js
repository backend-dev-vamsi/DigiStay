import express from "express";
import { createHosteller, getHostellers,getHostellerById,
    updateHosteller,
    deleteHosteller } from "../controllers/hostellerController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import tenantMiddleware from "../middleware/tenantMiddleware.js";

const hostellerRouter = express.Router();

hostellerRouter.use(authMiddleware, tenantMiddleware);

hostellerRouter.post("/", createHosteller);
hostellerRouter.get("/", getHostellers);
hostellerRouter.get("/:hostellerId", getHostellerById);
hostellerRouter.put("/:hostellerId", updateHosteller);
hostellerRouter.delete("/:hostellerId", deleteHosteller);

export default hostellerRouter;