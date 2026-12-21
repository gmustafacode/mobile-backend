import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { PERMISSIONS } from "../lib/rbac.js";
import {
    getTeamMembers,
    inviteTeamMember,
    updateMemberRole,
    removeTeamMember,
} from "../controllers/team.controller.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/members", authorizePermissions(PERMISSIONS.team.read), getTeamMembers);
router.post("/invite", authorizePermissions(PERMISSIONS.team.invite), inviteTeamMember);
router.patch("/members/:id/role", authorizePermissions(PERMISSIONS.team.manageRoles), updateMemberRole);
router.delete("/members/:id", authorizePermissions(PERMISSIONS.team.remove), removeTeamMember);

export default router;
