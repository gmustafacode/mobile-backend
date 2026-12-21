import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { PERMISSIONS } from "../lib/rbac.js";
import {
    createPost,
    getPosts,
    getScheduledPosts,
    retryScheduledPost,
    deletePost,
    getContentQueue,
    approveContentQueue,
    rejectContentQueue,
    fetchExternalContent,
    publishPostNow
} from "../controllers/post.controller.js";

const router = express.Router();

router.post("/", authMiddleware, authorizePermissions(PERMISSIONS.content.create), createPost);
router.get("/", authMiddleware, authorizePermissions(PERMISSIONS.content.read), getPosts);
router.get("/scheduled", authMiddleware, authorizePermissions(PERMISSIONS.content.read), getScheduledPosts);

// Queue (must be before /:id routes to avoid conflicts)
router.get("/queue", authMiddleware, authorizePermissions(PERMISSIONS.content.read), getContentQueue);
router.post("/queue/fetch", authMiddleware, authorizePermissions(PERMISSIONS.content.create), fetchExternalContent);

// Approve — support both POST and PUT so frontend can use either
router.post("/queue/:id/approve", authMiddleware, authorizePermissions(PERMISSIONS.content.approve), approveContentQueue);
router.put("/queue/:id/approve", authMiddleware, authorizePermissions(PERMISSIONS.content.approve), approveContentQueue);

// Reject — support both POST and PUT
router.post("/queue/:id/reject", authMiddleware, authorizePermissions(PERMISSIONS.content.reject), rejectContentQueue);
router.put("/queue/:id/reject", authMiddleware, authorizePermissions(PERMISSIONS.content.reject), rejectContentQueue);

// Post-level operations
router.post("/:id/publish", authMiddleware, authorizePermissions(PERMISSIONS.content.publish), publishPostNow);
router.post("/scheduled/:id/retry", authMiddleware, authorizePermissions(PERMISSIONS.content.schedule), retryScheduledPost);
router.post("/:id/retry", authMiddleware, authorizePermissions(PERMISSIONS.content.schedule), retryScheduledPost);
router.delete("/:id", authMiddleware, authorizePermissions(PERMISSIONS.content.delete), deletePost);


export default router;
