import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { PERMISSIONS } from "../lib/rbac.js";
import { getCalendarEvents } from "../controllers/calendar.controller.js";

const router = express.Router();

router.get("/", authMiddleware, authorizePermissions(PERMISSIONS.content.read), getCalendarEvents);

export default router;
