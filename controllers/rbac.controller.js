import {
    ROLES, ROLE_PERMISSIONS, ROLE_DESCRIPTIONS, ASSIGNABLE_ROLES,
    PLATFORM_ROLES, PERMISSIONS, effectivePermissions,
} from "../lib/rbac.js";

// Public catalog of roles and their permissions. This is safe to expose:
// it describes the permission *model*, not the caller's grant.
export const getRoles = async (req, res) => {
    try {
        const roles = Object.keys(ROLES).map((key) => {
            const role = ROLES[key];
            const { permissions } = effectivePermissions({ role });
            return {
                role,
                label: role.replace("_", " "),
                description: ROLE_DESCRIPTIONS[role],
                isPlatform: PLATFORM_ROLES.includes(role),
                permissions,
                assignable: ASSIGNABLE_ROLES[role] || [],
            };
        });
        res.status(200).json({ success: true, roles });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// Full permission catalogue (resource → action → id).
export const getPermissions = async (req, res) => {
    try {
        res.status(200).json({ success: true, permissions: PERMISSIONS });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// The authenticated caller's effective access: their role, their
// permission set, the roles they may assign, and their workspace.
export const getMyAccess = async (req, res) => {
    try {
        const user = req.user;
        const { role, permissions } = effectivePermissions(user);
        res.status(200).json({
            success: true,
            role,
            permissions,
            assignable: ASSIGNABLE_ROLES[role] || [],
            isPlatform: PLATFORM_ROLES.includes(role),
            workspace: user.workspace || null,
            status: user.status || "active",
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};
