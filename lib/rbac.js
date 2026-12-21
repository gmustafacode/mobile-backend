// =====================================================
// Centralized RBAC definitions — single source of truth.
// Roles, permissions and role→permission bundles live here
// only. Middleware and controllers import from this module.
// =====================================================

export const ROLES = Object.freeze({
    SUPER_ADMIN: "SUPER_ADMIN",
    ADMIN: "ADMIN",
    BUSINESS_OWNER: "BUSINESS_OWNER",
    MANAGER: "MANAGER",
    CONTENT_CREATOR: "CONTENT_CREATOR",
    VIEWER: "VIEWER",
});

// Least-privileged default role for newly registered users.
export const DEFAULT_ROLE = ROLES.BUSINESS_OWNER;

// Roles that can never be self-assigned or chosen at public registration.
export const PROTECTED_ROLES = Object.freeze([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

export const ROLE_DESCRIPTIONS = Object.freeze({
    [ROLES.SUPER_ADMIN]: "Full platform-level administrative access: manages platform users, roles, all business workspaces and platform analytics.",
    [ROLES.ADMIN]: "Administrative access within an authorized scope: manages users and business workspaces and reviews authorized activity.",
    [ROLES.BUSINESS_OWNER]: "Full management of their own business workspace: team, social accounts, content, analytics, automation and settings.",
    [ROLES.MANAGER]: "Manages assigned workspace operations, content and publishing workflows, and relevant analytics.",
    [ROLES.CONTENT_CREATOR]: "Creates and edits content, generates AI drafts and uploads media. No user, role or administrative access.",
    [ROLES.VIEWER]: "Read-only access to authorized business information, dashboards, calendars and analytics.",
});

// Platform-level roles may act across any workspace.
export const PLATFORM_ROLES = Object.freeze([ROLES.SUPER_ADMIN, ROLES.ADMIN]);

// Roles a given role may assign to teammates (role assignment authority).
// SUPER_ADMIN / ADMIN may assign any role.
export const ASSIGNABLE_ROLES = Object.freeze({
    [ROLES.SUPER_ADMIN]: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.CONTENT_CREATOR, ROLES.VIEWER],
    [ROLES.ADMIN]: [ROLES.BUSINESS_OWNER, ROLES.MANAGER, ROLES.CONTENT_CREATOR, ROLES.VIEWER],
    [ROLES.BUSINESS_OWNER]: [ROLES.MANAGER, ROLES.CONTENT_CREATOR, ROLES.VIEWER],
    [ROLES.MANAGER]: [ROLES.CONTENT_CREATOR, ROLES.VIEWER],
    [ROLES.CONTENT_CREATOR]: [],
    [ROLES.VIEWER]: [],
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
});

const all = (group) => Object.values(PERMISSIONS[group]);

export const ROLE_PERMISSIONS = Object.freeze({
    [ROLES.SUPER_ADMIN]: [
        ...all("users"),
        ...all("business"),
        ...all("team"),
        ...all("socialAccounts"),
        ...all("content"),
        ...all("analytics"),
        ...all("settings"),
        ...all("automation"),
    ],

    [ROLES.ADMIN]: [
        ...all("users"),
        ...all("business"),
        ...all("team"),
        PERMISSIONS.analytics.read,
        ...all("settings"),
    ],

    [ROLES.BUSINESS_OWNER]: [
        ...all("business"),
        ...all("team"),
        ...all("socialAccounts"),
        ...all("content"),
        ...all("analytics"),
        ...all("settings"),
        ...all("automation"),
    ],

    [ROLES.MANAGER]: [
        PERMISSIONS.business.read,
        PERMISSIONS.team.read,
        PERMISSIONS.team.invite,
        PERMISSIONS.team.update,
        PERMISSIONS.team.remove,
        PERMISSIONS.team.manageRoles,
        PERMISSIONS.socialAccounts.read,
        PERMISSIONS.socialAccounts.manage,
        PERMISSIONS.content.read,
        PERMISSIONS.content.update,
        PERMISSIONS.content.approve,
        PERMISSIONS.content.reject,
        PERMISSIONS.content.schedule,
        PERMISSIONS.content.publish,
        PERMISSIONS.analytics.read,
        PERMISSIONS.settings.read,
        PERMISSIONS.automation.read,
        PERMISSIONS.automation.create,
        PERMISSIONS.automation.update,
        PERMISSIONS.automation.delete,
    ],

    [ROLES.CONTENT_CREATOR]: [
        PERMISSIONS.business.read,
        PERMISSIONS.socialAccounts.read,
        PERMISSIONS.content.read,
        PERMISSIONS.content.create,
        PERMISSIONS.content.update,
        PERMISSIONS.analytics.read,
        PERMISSIONS.settings.read,
    ],

    [ROLES.VIEWER]: [
        PERMISSIONS.business.read,
        PERMISSIONS.team.read,
        PERMISSIONS.socialAccounts.read,
        PERMISSIONS.content.read,
        PERMISSIONS.analytics.read,
        PERMISSIONS.settings.read,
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

// A role may only grant roles present in its assignable list. The table is the
// single source of truth; there is no separate "own role" rule.
export function canAssignRole(actorRole, targetRole) {
    return (ASSIGNABLE_ROLES[actorRole] || []).includes(targetRole);
}

// Effective permissions for a user record (falls back to least privilege
// when the stored role is missing or invalid — never trusts the request).
export function effectivePermissions(user) {
    const role = isValidRole(user?.role) ? user.role : ROLES.VIEWER;
    return { role, permissions: rolePermissions(role) };
}
