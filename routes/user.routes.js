import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { PERMISSIONS } from "../lib/rbac.js";
import { getUserLimits, getUserProfile } from "../controllers/user.controller.js";

const router = express.Router();

router.get("/limits", authMiddleware, authorizePermissions(PERMISSIONS.settings.read), getUserLimits);
router.get("/profile", authMiddleware, authorizePermissions(PERMISSIONS.business.read), getUserProfile);

export default router;
