import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { PERMISSIONS } from "../lib/rbac.js";
import {
    getAnalyticsOverview,
    getFacebookAnalyticsData,
    getAIAnalyticsInsights,
    exportAnalyticsPDF
} from "../controllers/analytics.controller.js";

const router = express.Router();

router.get("/", authMiddleware, authorizePermissions(PERMISSIONS.analytics.read), getAnalyticsOverview);
router.get("/overview", authMiddleware, authorizePermissions(PERMISSIONS.analytics.read), getAnalyticsOverview);
router.get("/facebook", authMiddleware, authorizePermissions(PERMISSIONS.analytics.read), getFacebookAnalyticsData);
router.get("/insights", authMiddleware, authorizePermissions(PERMISSIONS.analytics.read), getAIAnalyticsInsights);
router.get("/export/pdf", authMiddleware, authorizePermissions(PERMISSIONS.analytics.export), exportAnalyticsPDF);

export default router;
