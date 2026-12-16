
import { Router } from "express";
import { createExpense,getAllExpenses,getExpenseById,updateExpense,deleteExpense } from "../controllers/expenseController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import checkRole from "../middleware/roleMiddleware.js";
import tenantMiddleware from "../middleware/tenantMiddleware.js";

const expenseRouter = Router();

expenseRouter.use(authMiddleware, tenantMiddleware);

expenseRouter.post("/", checkRole("ADMIN"), createExpense);
expenseRouter.get("/", checkRole("ADMIN"), getAllExpenses);
expenseRouter.get("/:expenseId", checkRole("ADMIN"), getExpenseById);
expenseRouter.put("/:expenseId", checkRole("ADMIN"), updateExpense);
expenseRouter.delete("/:expenseId", checkRole("ADMIN"), deleteExpense);

export default expenseRouter;
