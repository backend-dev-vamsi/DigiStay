import express from "express";
import { createUser, getAllUsers,getUserById,updateUserById,deleteUserById} from "../controllers/userController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import checkRole from "../middleware/roleMiddleware.js";
import tenantMiddleware from "../middleware/tenantMiddleware.js";

const userRouter = express.Router();

userRouter.post(
  "/",
  authMiddleware,
  tenantMiddleware,
  checkRole("ADMIN"),
  createUser,
);

userRouter.get(
  "/",
  authMiddleware,
  tenantMiddleware,
  checkRole("ADMIN"),
  getAllUsers,
);

userRouter.get(
  "/:userId",
  authMiddleware,
  tenantMiddleware,
  checkRole("ADMIN"),
  getUserById
);

userRouter.patch(
  "/:userId",
  authMiddleware,
  tenantMiddleware,
  checkRole("ADMIN"),
  updateUserById
);

userRouter.delete(
  "/:userId",
  authMiddleware,
  tenantMiddleware,
  checkRole("ADMIN"),
  deleteUserById
);

export default userRouter;
