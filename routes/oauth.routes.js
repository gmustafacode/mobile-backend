import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { PERMISSIONS } from "../lib/rbac.js";
import { googleAuth, githubAuth, linkAccount, getMe } from "../controllers/oauth.controller.js";

const router = express.Router();

router.post("/google", googleAuth);
router.post("/github", githubAuth);
router.post("/link", authMiddleware, authorizePermissions(PERMISSIONS.socialAccounts.manage), linkAccount);
router.get("/me", authMiddleware, getMe);

export default router;