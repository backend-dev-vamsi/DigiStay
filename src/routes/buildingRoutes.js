import express from "express";
import { createBuilding,getBuildings,getBuildingById,updateBuilding,deleteBuilding } from "../controllers/buildingController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import checkRole from "../middleware/roleMiddleware.js";
import tenantMiddleware from "../middleware/tenantMiddleware.js";
import roomRouter from "./roomRoutes.js";

const buildingRouter = express.Router();

buildingRouter.use(authMiddleware, tenantMiddleware);

buildingRouter.post("/", checkRole("ADMIN"), createBuilding);
buildingRouter.get("/", getBuildings);
buildingRouter.get("/:buildingId", getBuildingById);
buildingRouter.put("/:buildingId", checkRole("ADMIN"), updateBuilding);
buildingRouter.delete("/:buildingId", checkRole("ADMIN"), deleteBuilding);
buildingRouter.use(roomRouter);

export default buildingRouter;



