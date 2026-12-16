import { Router } from "express";

import {
  createRoomAllocation,
  getAllRoomAllocations,
  getRoomAllocationById,
  updateRoomAllocation,
  startVacatingRoom,
  confirmVacatedRoom
} from "../controllers/roomAllocationController.js";

import authMiddleware from "../middleware/authMiddleware.js";
import checkRole from "../middleware/roleMiddleware.js";
import tenantMiddleware from "../middleware/tenantMiddleware.js";

const roomAllocationRouter = Router();

roomAllocationRouter.use(authMiddleware, tenantMiddleware);

roomAllocationRouter.post("/", checkRole("ADMIN"), createRoomAllocation);

roomAllocationRouter.get("/", checkRole("ADMIN"), getAllRoomAllocations);

roomAllocationRouter.get("/:allocationId", checkRole("ADMIN"), getRoomAllocationById);

roomAllocationRouter.put("/:allocationId", checkRole("ADMIN"), updateRoomAllocation);

roomAllocationRouter.post("/:allocationId/vacate", checkRole("ADMIN"), startVacatingRoom);

roomAllocationRouter.post("/:allocationId/confirm-vacated", checkRole("ADMIN"), confirmVacatedRoom);

export default roomAllocationRouter;
