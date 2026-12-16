import express from "express";
import { createRoom,getAllRoomsByBuildingId,getRoomByBuildingId,updateRoomByBuildingId,deleteRoomByBuildingId } from "../controllers/roomController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import checkRole from "../middleware/roleMiddleware.js";
import tenantMiddleware from "../middleware/tenantMiddleware.js";

const roomRouter = express.Router();

roomRouter.use(authMiddleware, tenantMiddleware);

roomRouter.post("/", checkRole("ADMIN"), createRoom);
roomRouter.get("/building/:buildingId", getAllRoomsByBuildingId);
roomRouter.get("/building/:buildingId/room/:roomId", getRoomByBuildingId);
roomRouter.put("/building/:buildingId/room/:roomId", checkRole("ADMIN"), updateRoomByBuildingId);
roomRouter.delete("/building/:buildingId/room/:roomId", checkRole("ADMIN"), deleteRoomByBuildingId);
export default roomRouter;
