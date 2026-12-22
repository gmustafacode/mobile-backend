import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { ROLES, PERMISSIONS } from "../lib/rbac.js";
import { getAdminOverview, listUsers, setUserRole, setUserStatus, updatePlatformStatus } from "../controllers/admin.controller.js";

const router = express.Router();

// Global administration surface. The permission gate (platform.manage) is
// already exclusive to SUPER_ADMIN, and the explicit role check keeps the
// intent visible and safe if the permission model ever changes.
router.use(authMiddleware, authorizePermissions(PERMISSIONS.platform.manage));
router.use((req, res, next) => {
    if (req.user?.role !== ROLES.SUPER_ADMIN) {
        return res.status(403).json({ message: "Only SUPER_ADMIN can access global administration.", code: "FORBIDDEN_PLATFORM_MANAGEMENT" });
    }
    next();
});

router.get("/overview", getAdminOverview);
router.get("/users", listUsers);
router.patch("/users/:id/role", setUserRole);
router.patch("/users/:id/status", setUserStatus);
router.patch("/platform/:key/status", updatePlatformStatus);

export default router;
