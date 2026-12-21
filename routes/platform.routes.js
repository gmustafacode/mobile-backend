import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions, authorizeRoles } from "../middleware/rbac.js";
import { ROLES, PERMISSIONS } from "../lib/rbac.js";
import { getPlatforms, getPlatform, updatePlatformStatus } from "../controllers/platform.controller.js";

const router = express.Router();

// All platform management requires SUPER_ADMIN or users with platform.manage permission.
// For this FYP, only SUPER_ADMIN has platform.manage.
router.use(authMiddleware, authorizePermissions(PERMISSIONS.platform.manage));
router.use((req, res, next) => {
    // Enforce role restriction: only SUPER_ADMIN can manage platforms.
    if (req.user?.role !== ROLES.SUPER_ADMIN) {
        return res.status(403).json({ message: "Only SUPER_ADMIN can manage platform status.", code: "FORBIDDEN_PLATFORM_MANAGEMENT" });
    }
    next();
});

router.get("/", getPlatforms);
router.get("/:platform", getPlatform);
router.patch("/:platform/status", updatePlatformStatus);

export default router;
