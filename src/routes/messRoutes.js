import { Router } from "express";
import { createMealTimeSlot,getAllMealTimeSlots,getMealTimeSlotById,updateMealTimeSlot,deleteMealTimeSlot,createWeeklyMenu,getAllWeeklyMenu,getWeeklyMenuById,updateWeeklyMenu } from "../controllers/messController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import checkRole from "../middleware/roleMiddleware.js";
import tenantMiddleware from "../middleware/tenantMiddleware.js";

const messRouter = Router();

messRouter.use(authMiddleware, tenantMiddleware);

messRouter.post("/time-slots", checkRole("ADMIN"), createMealTimeSlot);
messRouter.get("/time-slots", checkRole("ADMIN"), getAllMealTimeSlots);
messRouter.get("/time-slots/:slotId", checkRole("ADMIN"), getMealTimeSlotById);
messRouter.put("/time-slots/:slotId", checkRole("ADMIN"), updateMealTimeSlot);
messRouter.delete("/time-slots/:slotId", checkRole("ADMIN"), deleteMealTimeSlot);
messRouter.post("/weekly-menus", checkRole("ADMIN"), createWeeklyMenu);
messRouter.get("/weekly-menus", checkRole("ADMIN"), getAllWeeklyMenu);
messRouter.get("/weekly-menus/:weeklyMenuId", checkRole("ADMIN"), getWeeklyMenuById);
messRouter.put("/weekly-menus/:weeklyMenuId", checkRole("ADMIN"), updateWeeklyMenu);



export default messRouter;
