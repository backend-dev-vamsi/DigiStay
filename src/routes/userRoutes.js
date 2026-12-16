import express from "express";
import { createUser } from "../controllers/userController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import checkRole from "../middleware/roleMiddleware.js";
import tenantMiddleware from "../middleware/tenantMiddleware.js";

const userRouter = express.Router();

userRouter.post(
  "/",
  authMiddleware,
  tenantMiddleware,
  checkRole("ADMIN"),
  createUser
);

export default userRouter;