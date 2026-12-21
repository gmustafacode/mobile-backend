import {
    ROLES, PLATFORM_ROLES, hasPermission, canAssignRole,
    isValidRole, effectivePermissions,
} from "../lib/rbac.js";

// =====================================================
// authorizeRoles(...roles)
// Restricts a route to a set of roles. Must run AFTER
// authenticateUser so req.user exists.
// =====================================================
export const authorizeRoles = (...roles) => (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: "Unauthenticated" });
    if (!roles.includes(req.user.role)) {
        return res.status(403).json({ message: "You do not have access to this resource.", code: "FORBIDDEN_ROLE" });
    }
    next();
};

// =====================================================
// authorizePermissions(...permissions)
// Requires that the authenticated user's role carries at
// least one of the given permissions (any-of).
// =====================================================
export const authorizePermissions = (...permissions) => (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: "Unauthenticated" });
    if (permissions.some((p) => hasPermission(req.user.role, p))) return next();
    return res.status(403).json({
        message: "You are not authorized to perform this action.",
        code: "FORBIDDEN_PERMISSION",
        required: permissions,
    });
};

// =====================================================
// authorizePermission(permission) — convenience for single permission.
// =====================================================
export const authorizePermission = (permission) => authorizePermissions(permission);

// =====================================================
// verifyWorkspaceAccess
// Ensures the requester may act on the given target workspace / user.
// Platform roles (SUPER_ADMIN, ADMIN) may act across workspaces.
// Other roles may only act inside their own workspace.
//
// Pass { ownerId } (the user id whose workspace is being targeted).
// =====================================================
export const verifyWorkspaceAccess = ({ field = "ownerId" } = {}) => (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: "Unauthenticated" });

    const targetOwner = String(req.params[field] ?? req.body[field] ?? req.query[field] ?? req.user._id);

    // Same user or same workspace owner.
    const inOwnWorkspace = targetOwner === String(req.user._id);
    const platformRole = PLATFORM_ROLES.includes(req.user.role);

    if (inOwnWorkspace || platformRole) return next();

    // Otherwise 404 — deliberately conceal that another workspace exists.
    return res.status(404).json({ message: "Resource not found.", code: "WORKSPACE_NOT_FOUND" });
};

// =====================================================
// verifyResourceOwnership
// Confirms that a specific resource (passed via a model + field)
// belongs to the requester's workspace before an action proceeds.
// Usage: verifyResourceOwnership({ model: Post, idParam: "id" })
// =====================================================
export const verifyResourceOwnership = ({ model, idParam = "id", ownerField = "userId" }) =>
    async (req, res, next) => {
        try {
            if (!req.user) return res.status(401).json({ message: "Unauthenticated" });
            const resourceId = req.params[idParam];
            if (!resourceId) return res.status(400).json({ message: `Missing resource id "${idParam}"` });

            const resource = await model.findById(resourceId).lean();
            if (!resource) return res.status(404).json({ message: "Resource not found.", code: "RESOURCE_NOT_FOUND" });

            const resourceOwnerId = String(resource[ownerField] ?? "");
            const inOwnWorkspace = resourceOwnerId === String(req.user._id);
            const platformRole = PLATFORM_ROLES.includes(req.user.role);

            if (inOwnWorkspace || platformRole) {
                req.resource = resource;
                return next();
            }
            // Conceal cross-workspace resources to prevent enumeration.
            return res.status(404).json({ message: "Resource not found.", code: "WORKSPACE_NOT_FOUND" });
        } catch (error) {
            next(error);
        }
    };

// =====================================================
// assignRoleToTeamMember — validates that a role assignment is
// within the actor's authority (used by team endpoints).
// =====================================================
export function validateRoleAssignment(req, targetRole, targetUserId) {
    const actor = req.user;
    if (!isValidRole(targetRole)) {
        return { ok: false, status: 400, message: "Invalid role", code: "INVALID_ROLE" };
    }
    if (!canAssignRole(actor.role, targetRole)) {
        return {
            ok: false,
            status: 403,
            message: "You are not allowed to assign this role.",
            code: "FORBIDDEN_ROLE_ASSIGNMENT",
            assignable: ["BUSINESS_OWNER", "MANAGER", "CONTENT_CREATOR", "VIEWER"].filter((r) => canAssignRole(actor.role, r)),
        };
    }
    // A team manager/owner cannot reassign the role of a platform admin who
    // is above them — only SUPER_ADMIN/ADMIN manage those.
    if (!PLATFORM_ROLES.includes(actor.role) && PLATFORM_ROLES.includes(targetRole)) {
        return {
            ok: false,
            status: 403,
            message: "You cannot assign an administrative role.",
            code: "FORBIDDEN_ROLE_ASSIGNMENT",
        };
    }
    void targetUserId;
    return { ok: true, role: targetRole };
}

export { ROLES, effectivePermissions };
