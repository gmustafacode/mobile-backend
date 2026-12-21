import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { PERMISSIONS } from "../lib/rbac.js";
import { getRoles, getPermissions, getMyAccess } from "../controllers/rbac.controller.js";

const router = express.Router();

// Catalog endpoints are public-safe: they describe the model, not the caller.
router.get("/roles", getRoles);
router.get("/permissions", getPermissions);

// The caller's own effective access requires authentication.
router.get("/my-access", authMiddleware, getMyAccess);

// Platform-administration: only SUPER_ADMIN / ADMIN may enumerate users.
router.get("/users",
    authMiddleware,
    authorizePermissions(PERMISSIONS.users.read),
    async (req, res) => {
        try {
            const User = (await import("../models/user.model.js")).default;
            const role = req.query.role ? String(req.query.role).toUpperCase() : undefined;
            const filter = role ? { role } : {};
            const users = await User.find(filter).select("-password").lean();
            res.status(200).json({ success: true, users: users.map((u) => ({
                id: u._id, name: u.name, email: u.email, role: u.role,
                status: u.status, workspace: u.workspace || null,
            })) });
        } catch (error) {
            res.status(500).json({ success: false, message: error.message });
        }
    },
);

export default router;
