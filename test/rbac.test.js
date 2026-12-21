import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import {
    ROLES,
    PERMISSIONS,
    ROLE_PERMISSIONS,
    hasPermission,
    effectivePermissions,
    canAssignRole,
    ROLE_DESCRIPTIONS,
    ASSIGNABLE_ROLES,
} from "../lib/rbac.js";
import {
    authorizePermissions,
    authorizeRoles,
    verifyWorkspaceAccess,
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
    return { _id: "user-1", role: "ADMIN", status: "active", ...overrides };
}

// ---- Centralized definitions ----

test("all two roles are defined with descriptions and permission bundles", () => {
    const expected = ["SUPER_ADMIN", "ADMIN"];
    assert.deepEqual(Object.values(ROLES), expected);
    for (const role of expected) {
        assert.ok(ROLE_DESCRIPTIONS[role], `description missing for ${role}`);
        assert.ok(Array.isArray(ROLE_PERMISSIONS[role]) && ROLE_PERMISSIONS[role].length > 0, `permissions missing for ${role}`);
        assert.ok(ASSIGNABLE_ROLES[role], `assignable map missing for ${role}`);
    }
});

test("permission bundles follow least-privilege expectations", () => {
    // SUPER_ADMIN: full access
    assert.ok(hasPermission("SUPER_ADMIN", "users.read"));
    assert.ok(hasPermission("SUPER_ADMIN", "content.publish"));
    assert.ok(hasPermission("SUPER_ADMIN", "team.manage_roles"));
    assert.ok(hasPermission("SUPER_ADMIN", "settings.update"));
    assert.ok(hasPermission("SUPER_ADMIN", "automation.create"));

    // ADMIN: normal application permissions
    assert.ok(hasPermission("ADMIN", "users.read"));
    assert.ok(hasPermission("ADMIN", "content.read"));
    assert.ok(hasPermission("ADMIN", "content.create"));
    assert.ok(hasPermission("ADMIN", "team.read"));
    assert.ok(hasPermission("ADMIN", "settings.read"));
    assert.ok(hasPermission("ADMIN", "analytics.read"));

    // ADMIN does NOT have:
    assert.ok(!hasPermission("ADMIN", "users.manage_roles"));
    assert.ok(!hasPermission("ADMIN", "business.delete"));
    assert.ok(!hasPermission("ADMIN", "social_accounts.manage"));
});

// ---- Middleware ----

test("authorizePermissions passes when the role carries the permission", () => {
    const mw = authorizePermissions("content.read");
    const req = { user: makeUser({ role: "SUPER_ADMIN" }) };
    const res = fakeRes();
    let next = false;
    mw(req, res, () => { next = true; });
    assert.equal(next, true);
});

test("authorizePermissions returns 403 when the permission is missing", () => {
    const mw = authorizePermissions("users.manage_roles");
    const req = { user: makeUser({ role: "ADMIN" }) };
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

test("authorizeRoles allows listed roles", () => {
    const mw = authorizeRoles("SUPER_ADMIN", "ADMIN");
    const req = { user: makeUser({ role: "ADMIN" }) };
    const res = fakeRes();
    let next = false;
    mw(req, res, () => { next = true; });
    assert.equal(next, true);
});

test("authorizeRoles blocks unknown roles with 403", () => {
    const mw = authorizeRoles("SUPER_ADMIN", "ADMIN");
    const req = { user: makeUser({ role: "ADMIN" }) };
    const res = fakeRes();
    // ADMIN is allowed — use an unknown role to test blocking
    const badReq = { user: { ...makeUser(), role: "GHOST" } };
    mw(badReq, res, () => { assert.fail("next should not be called"); });
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "FORBIDDEN_ROLE");
});

test("verifyWorkspaceAccess allows platform roles anywhere", () => {
    const mw = verifyWorkspaceAccess({ field: "ownerId" });
    // ADMIN is a platform role and may act across workspaces
    let next = false;
    mw({ user: makeUser({ role: "ADMIN" }), params: { ownerId: "other-owner" }, body: {}, query: {} }, fakeRes(), () => { next = true; });
    assert.equal(next, true);
});

test("verifyWorkspaceAccess allows same workspace owner", () => {
    const mw = verifyWorkspaceAccess({ field: "ownerId" });
    let next = false;
    mw({ user: makeUser(), params: { ownerId: "user-1" }, body: {}, query: {} }, fakeRes(), () => { next = true; });
    assert.equal(next, true);
});

test("validateRoleAssignment enforces the assignable-role table", () => {
    const owner = { user: makeUser({ role: "SUPER_ADMIN" }) };
    assert.equal((validateRoleAssignment(owner, "ADMIN", "u2")).ok, true);
    assert.equal((validateRoleAssignment(owner, "ADMIN", "u2")).role, "ADMIN");
    // Owner cannot grant roles outside its authority
    assert.equal((validateRoleAssignment(owner, "CONTENT_CREATOR", "u2")).ok, false);
    assert.equal((validateRoleAssignment(owner, "BUSINESS_OWNER", "u2")).ok, false);
    // A non-owner cannot assign roles
    const other = { user: makeUser({ role: "ADMIN" }) };
    assert.equal((validateRoleAssignment(other, "ADMIN", "u2")).ok, false);
});

test("effectivePermissions falls back to least privilege for bad roles", () => {
    assert.deepEqual(effectivePermissions({ role: "GHOST" }).role, "ADMIN");
    assert.deepEqual(effectivePermissions(undefined).role, "ADMIN");
    assert.deepEqual(effectivePermissions({ role: "ADMIN" }).permissions, ROLE_PERMISSIONS.ADMIN);
});

// ---- Auth middleware identity ----

test("auth middleware keeps rejecting tokens without identity", async () => {
    process.env.JWT_SECRET = "rbac-test-secret";
    const req = { headers: { authorization: `Bearer ${jwt.sign({ role: "SUPER_ADMIN" }, "rbac-test-secret")}` } };
    const res = fakeRes();
    await authMiddleware(req, res, () => { assert.fail("next must not be called"); });
    assert.equal(res.statusCode, 401);
    // A spoofed role inside the token is never trusted.
    assert.equal(req.user, undefined);
});

test("auth middleware attaches only the signed user identity", () => {
    process.env.JWT_SECRET = "rbac-test-secret";
    const request = { headers: { authorization: `Bearer ${jwt.sign({ id: "user-a" }, process.env.JWT_SECRET)}` } };
    const response = { status: () => response, json: () => response };
    let nextCalled = false;
    authMiddleware(request, response, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(request.userId, "user-a");
});