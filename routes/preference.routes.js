import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { PERMISSIONS } from "../lib/rbac.js";
import { getPreferences, updatePreferences } from "../controllers/preference.controller.js";

const router = express.Router();

router.get("/", authMiddleware, authorizePermissions(PERMISSIONS.settings.read), getPreferences);
router.put("/", authMiddleware, authorizePermissions(PERMISSIONS.settings.update), updatePreferences);

export default router;
