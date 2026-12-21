import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import {
    ROLES, PERMISSIONS, ROLE_PERMISSIONS,
    hasPermission, effectivePermissions, canAssignRole,
    ROLE_DESCRIPTIONS, ASSIGNABLE_ROLES,
} from "../lib/rbac.js";
import {
    authorizePermissions, authorizeRoles, verifyWorkspaceAccess,
    validateRoleAssignment,
} from "../middleware/rbac.js";
import authMiddleware from "../middleware/auth.js";

function fakeRes() {
    const res = { statusCode: null, body: null };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (body) => { res.body = body; return res; };
    return res;
}

function makeUser(overrides = {}) {
    return { _id: "user-1", role: "BUSINESS_OWNER", status: "active", ...overrides };
}

// ---- Centralized definitions ----

test("all six roles are defined with descriptions and permission bundles", () => {
    const expected = ["SUPER_ADMIN", "ADMIN", "BUSINESS_OWNER", "MANAGER", "CONTENT_CREATOR", "VIEWER"];
    assert.deepEqual(Object.values(ROLES), expected);
    for (const role of expected) {
        assert.ok(ROLE_DESCRIPTIONS[role], `description missing for ${role}`);
        assert.ok(Array.isArray(ROLE_PERMISSIONS[role]) && ROLE_PERMISSIONS[role].length > 0, `permissions missing for ${role}`);
        assert.ok(ASSIGNABLE_ROLES[role], `assignable map missing for ${role}`);
    }
});

test("permission bundles follow least-privilege expectations", () => {
    // VIEWER: read-only — no create/delete/approve/publish.
    assert.ok(hasPermission("VIEWER", "content.read"));
    assert.ok(!hasPermission("VIEWER", "content.create"));
    assert.ok(!hasPermission("VIEWER", "content.delete"));
    assert.ok(!hasPermission("VIEWER", "content.approve"));
    assert.ok(!hasPermission("VIEWER", "content.publish"));
    assert.ok(!hasPermission("VIEWER", "team.invite"));
    assert.ok(!hasPermission("VIEWER", "settings.update"));

    // CONTENT_CREATOR: can create + generate, cannot approve/publish/manage team.
    assert.ok(hasPermission("CONTENT_CREATOR", "content.create"));
    assert.ok(!hasPermission("CONTENT_CREATOR", "content.approve"));
    assert.ok(!hasPermission("CONTENT_CREATOR", "content.publish"));
    assert.ok(!hasPermission("CONTENT_CREATOR", "team.invite"));
    assert.ok(!hasPermission("CONTENT_CREATOR", "users.read"));

    // MANAGER: approves and publishes, but cannot manage users or delete business.
    assert.ok(hasPermission("MANAGER", "content.approve"));
    assert.ok(hasPermission("MANAGER", "content.publish"));
    assert.ok(hasPermission("MANAGER", "team.manage_roles"));
    assert.ok(!hasPermission("MANAGER", "users.create"));
    assert.ok(!hasPermission("MANAGER", "business.delete"));

    // BUSINESS_OWNER: full workspace access, no platform user management.
    assert.ok(hasPermission("BUSINESS_OWNER", "team.manage_roles"));
    assert.ok(hasPermission("BUSINESS_OWNER", "content.publish"));
    assert.ok(hasPermission("BUSINESS_OWNER", "analytics.export"));
    assert.ok(!hasPermission("BUSINESS_OWNER", "users.manage_roles"));

    // SUPER_ADMIN / ADMIN: platform-level user & business management.
    assert.ok(hasPermission("SUPER_ADMIN", "users.manage_roles"));
    assert.ok(hasPermission("ADMIN", "users.read"));
    assert.ok(hasPermission("ADMIN", "business.manage"));

    // Role ids used by routes must exist in the PERMISSIONS catalogue.
    const used = [
        PERMISSIONS.users.read, PERMISSIONS.users.manageRoles,
        PERMISSIONS.business.read, PERMISSIONS.business.manage,
        PERMISSIONS.team.read, PERMISSIONS.team.invite, PERMISSIONS.team.remove, PERMISSIONS.team.manageRoles,
        PERMISSIONS.socialAccounts.read, PERMISSIONS.socialAccounts.connect, PERMISSIONS.socialAccounts.disconnect, PERMISSIONS.socialAccounts.manage,
        PERMISSIONS.content.read, PERMISSIONS.content.create, PERMISSIONS.content.approve, PERMISSIONS.content.reject,
        PERMISSIONS.content.schedule, PERMISSIONS.content.publish, PERMISSIONS.content.delete,
        PERMISSIONS.analytics.read, PERMISSIONS.analytics.export,
        PERMISSIONS.settings.read, PERMISSIONS.settings.update,
        PERMISSIONS.automation.read, PERMISSIONS.automation.create,
    ];
    const known = new Set(Object.values(ROLE_PERMISSIONS).flat());
    for (const p of used) assert.ok(known.has(p), `permission ${p} not present in any role bundle`);
});

// ---- Middleware ----

test("authorizePermissions passes when the role carries the permission", () => {
    const mw = authorizePermissions("content.read");
    const req = { user: makeUser({ role: "VIEWER" }) };
    const res = fakeRes();
    let next = false;
    mw(req, res, () => { next = true; });
    assert.equal(next, true);
});

test("authorizePermissions returns 403 when the permission is missing", () => {
    const mw = authorizePermissions("content.approve");
    const req = { user: makeUser({ role: "CONTENT_CREATOR" }) };
    const res = fakeRes();
    let next = false;
    mw(req, res, () => { next = true; });
    assert.equal(next, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "FORBIDDEN_PERMISSION");
});

test("authorizePermissions returns 401 without a user (no trust in the request)", () => {
    const mw = authorizePermissions("content.read");
    const req = {};
    const res = fakeRes();
    mw(req, res, () => { assert.fail("next should not be called"); });
    assert.equal(res.statusCode, 401);
});

test("authorizeRoles blocks non-listed roles with 403", () => {
    const mw = authorizeRoles("SUPER_ADMIN", "ADMIN");
    const req = { user: makeUser({ role: "BUSINESS_OWNER" }) };
    const res = fakeRes();
    let next = false;
    mw(req, res, () => { next = true; });
    assert.equal(next, false);
    assert.equal(res.statusCode, 403);
});

test("verifyWorkspaceAccess isolates workspaces (404 hides foreign resources)", () => {
    const mw = verifyWorkspaceAccess({ field: "ownerId" });
    const req = { user: makeUser({ role: "BUSINESS_OWNER" }), params: { ownerId: "other-owner" }, body: {}, query: {} };
    const res = fakeRes();
    mw(req, res, () => { assert.fail("next should not be called"); });
    assert.equal(res.statusCode, 404);
    assert.equal(res.body.code, "WORKSPACE_NOT_FOUND");
});

test("verifyWorkspaceAccess allows the same workspace and platform roles", () => {
    const mw = verifyWorkspaceAccess({ field: "ownerId" });
    let next = false;
    mw({ user: makeUser(), params: { ownerId: "user-1" }, body: {}, query: {} }, fakeRes(), () => { next = true; });
    assert.equal(next, true);
    next = false;
    mw({ user: makeUser({ role: "ADMIN" }), params: { ownerId: "other-owner" }, body: {}, query: {} }, fakeRes(), () => { next = true; });
    assert.equal(next, true);
});

test("validateRoleAssignment enforces the assignable-role table", () => {
    const owner = { user: makeUser({ role: "BUSINESS_OWNER" }) };
    assert.equal((validateRoleAssignment(owner, "MANAGER", "u2")).ok, true);
    assert.equal((validateRoleAssignment(owner, "CONTENT_CREATOR", "u2")).ok, true);
    // Owner cannot grant SUPER_ADMIN or ADMIN.
    assert.equal((validateRoleAssignment(owner, "SUPER_ADMIN", "u2")).ok, false);
    assert.equal((validateRoleAssignment(owner, "ADMIN", "u2")).ok, false);
    // VIEWER cannot assign anyone.
    const viewer = { user: makeUser({ role: "VIEWER" }) };
    assert.equal((validateRoleAssignment(viewer, "VIEWER", "u2")).ok, false);
    // Unknown role is rejected with 400.
    const bad = validateRoleAssignment(owner, "GODMODE", "u2");
    assert.equal(bad.ok, false);
    assert.equal(bad.status, 400);
});

test("effectivePermissions falls back to least privilege for bad roles", () => {
    assert.deepEqual(effectivePermissions({ role: "GHOST" }).role, "VIEWER");
    assert.deepEqual(effectivePermissions(undefined).role, "VIEWER");
    assert.deepEqual(effectivePermissions({ role: "VIEWER" }).permissions, ROLE_PERMISSIONS.VIEWER);
});

// ---- Auth middleware identity (DB-dependent branches are covered by the
//      existing isolation test; here we verify the 401/role-payload surface) ----

test("auth middleware keeps rejecting tokens without identity", async () => {
    process.env.JWT_SECRET = "rbac-test-secret";
    const req = { headers: { authorization: `Bearer ${jwt.sign({ role: "SUPER_ADMIN" }, "rbac-test-secret")}` } };
    const res = fakeRes();
    await authMiddleware(req, res, () => { assert.fail("next must not be called"); });
    assert.equal(res.statusCode, 401);
    // A spoofed role inside the token is never trusted.
    assert.equal(req.user, undefined);
});
