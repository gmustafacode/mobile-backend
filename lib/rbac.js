// =====================================================
// Two-role RBAC definitions — single source of truth.
// Roles: SUPER_ADMIN, ADMIN only.
// All six-role fallback logic removed.
// =====================================================

export const ROLES = Object.freeze({
    SUPER_ADMIN: "SUPER_ADMIN",
    ADMIN: "ADMIN",
});

// Least-privilege default role for newly registered users.
export const DEFAULT_ROLE = ROLES.ADMIN;

// Roles that can never be self-assigned or chosen at public registration.
export const PROTECTED_ROLES = Object.freeze([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

export const ROLE_DESCRIPTIONS = Object.freeze({
    [ROLES.SUPER_ADMIN]: "Full platform-level administrative access: manages platform users, roles, all business workspaces and platform analytics.",
    [ROLES.ADMIN]: "Administrative access within an authorized scope: manages users and business workspaces and reviews authorized activity.",
});

// Platform-level roles may act across any workspace.
export const PLATFORM_ROLES = Object.freeze([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

// Roles a given role may assign to teammates (role assignment authority).
export const ASSIGNABLE_ROLES = Object.freeze({
    [ROLES.SUPER_ADMIN]: [ROLES.SUPER_ADMIN, ROLES.ADMIN],
    [ROLES.ADMIN]: [],
});

// =====================================================
// Permissions by resource and action
// =====================================================
export const PERMISSIONS = Object.freeze({
    users: {
        read: "users.read",
        create: "users.create",
        update: "users.update",
        delete: "users.delete",
        manageRoles: "users.manage_roles",
    },
    business: {
        read: "business.read",
        create: "business.create",
        update: "business.update",
        delete: "business.delete",
        manage: "business.manage",
    },
    team: {
        read: "team.read",
        invite: "team.invite",
        update: "team.update",
        remove: "team.remove",
        manageRoles: "team.manage_roles",
    },
    socialAccounts: {
        read: "social_accounts.read",
        connect: "social_accounts.connect",
        disconnect: "social_accounts.disconnect",
        manage: "social_accounts.manage",
    },
    content: {
        read: "content.read",
        create: "content.create",
        update: "content.update",
        delete: "content.delete",
        approve: "content.approve",
        reject: "content.reject",
        schedule: "content.schedule",
        publish: "content.publish",
    },
    analytics: {
        read: "analytics.read",
        export: "analytics.export",
    },
    settings: {
        read: "settings.read",
        update: "settings.update",
    },
    automation: {
        read: "automation.read",
        create: "automation.create",
        update: "automation.update",
        delete: "automation.delete",
    },
    platform: {
        manage: "platform.manage",
    },
});

// Role → permission bundles
export const ROLE_PERMISSIONS = Object.freeze({
    [ROLES.SUPER_ADMIN]: [
        ...Object.values(PERMISSIONS.users),
        ...Object.values(PERMISSIONS.business),
        ...Object.values(PERMISSIONS.team),
        ...Object.values(PERMISSIONS.socialAccounts),
        ...Object.values(PERMISSIONS.content),
        ...Object.values(PERMISSIONS.analytics),
        ...Object.values(PERMISSIONS.settings),
        PERMISSIONS.platform.manage,
        PERMISSIONS.automation.read,
        PERMISSIONS.automation.create,
        PERMISSIONS.automation.update,
        PERMISSIONS.automation.delete,
    ],

    [ROLES.ADMIN]: [
        // ADMIN gets standard user permissions but NOT users.manage_roles or business.delete
        PERMISSIONS.users.read,
        PERMISSIONS.users.create,
        PERMISSIONS.users.update,
        PERMISSIONS.users.delete,
        PERMISSIONS.business.read,
        PERMISSIONS.business.create,
        PERMISSIONS.business.update,
        PERMISSIONS.business.manage,
        ...Object.values(PERMISSIONS.team),
        ...Object.values(PERMISSIONS.socialAccounts),
        ...Object.values(PERMISSIONS.content),
        PERMISSIONS.analytics.read,
        ...Object.values(PERMISSIONS.settings),
        PERMISSIONS.automation.read,
        PERMISSIONS.automation.create,
    ],
});

// =====================================================
// Helpers
// =====================================================

export function isValidRole(role) {
    return Object.values(ROLES).includes(role);
}

export function rolePermissions(role) {
    return ROLE_PERMISSIONS[role] || [];
}

export function hasPermission(role, permission) {
    return rolePermissions(role).includes(permission);
}

// A role may only grant roles present in its assignable list.
export function canAssignRole(actorRole, targetRole) {
    return (ASSIGNABLE_ROLES[actorRole] || []).includes(targetRole);
}

// Effective permissions for a user record — never trusts the request.
// Falls back to ADMIN when the stored role is missing or invalid.
export function effectivePermissions(user) {
    const role = isValidRole(user?.role) ? user.role : ROLES.ADMIN;
    return { role, permissions: rolePermissions(role) };
}