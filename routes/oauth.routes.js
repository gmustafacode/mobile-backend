import express from "express";
import authMiddleware from "../middleware/auth.js";
import { googleAuth, githubAuth, linkAccount, getMe } from "../controllers/oauth.controller.js";

const router = express.Router();

router.post("/google", googleAuth);
router.post("/github", githubAuth);
router.post("/link", authMiddleware, linkAccount);
router.get("/me", authMiddleware, getMe);

export default router;