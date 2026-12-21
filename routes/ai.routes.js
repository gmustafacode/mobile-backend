import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { PERMISSIONS } from "../lib/rbac.js";
import {
    generatePostContent,
    moderatePostContent,
    runAiBatch,
    getAiLogs,
    suggestAiTopics,
    refinePostContent
} from "../controllers/ai.controller.js";

const router = express.Router();

router.post("/generate", authMiddleware, authorizePermissions(PERMISSIONS.content.create), generatePostContent);
router.post("/suggest-topics", authMiddleware, authorizePermissions(PERMISSIONS.content.create), suggestAiTopics);
router.get("/suggest-topics", authMiddleware, authorizePermissions(PERMISSIONS.content.create), suggestAiTopics);
router.post("/refine", authMiddleware, authorizePermissions(PERMISSIONS.content.create), refinePostContent);
router.post("/moderate", authMiddleware, authorizePermissions(PERMISSIONS.content.create), moderatePostContent);
router.post("/batch", authMiddleware, authorizePermissions(PERMISSIONS.automation.create), runAiBatch);
router.get("/logs", authMiddleware, authorizePermissions(PERMISSIONS.automation.read), getAiLogs);

export default router;
