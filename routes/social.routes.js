import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { PERMISSIONS } from "../lib/rbac.js";
import { getConnectedAccounts, disconnectAccount } from "../controllers/social.controller.js";

const router = express.Router();

router.get("/accounts", authMiddleware, authorizePermissions(PERMISSIONS.socialAccounts.read), getConnectedAccounts);
router.delete("/accounts/:id", authMiddleware, authorizePermissions(PERMISSIONS.socialAccounts.disconnect), disconnectAccount);

export default router;
