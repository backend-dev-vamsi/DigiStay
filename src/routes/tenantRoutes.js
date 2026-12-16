import express from "express";
import { registerTenant } from "../controllers/tenantController.js";
import { verifyTenantRegistrationKey } from "../middleware/verifyTenantRegistrationKey.js";

const tenantRouter = express.Router();

tenantRouter.post(
  "/",
  verifyTenantRegistrationKey,
  registerTenant
);

export default tenantRouter;