import User from "../models/user.model.js";
import Post from "../models/post.model.js";
import ScheduledPost from "../models/scheduledPost.model.js";
import SocialAccount from "../models/socialAccount.model.js";
import PlatformConfiguration from "../models/platformConfiguration.model.js";
import { ROLES, isValidRole } from "../lib/rbac.js";
export { updatePlatformStatus } from "../controllers/platform.controller.js";

// =====================================================
// GET /api/admin/overview
// Real aggregate numbers for the Super Admin dashboard.
// =====================================================
export const getAdminOverview = async (req, res) => {
    try {
        const [
            totalUsers,
            activeUsers,
            suspendedUsers,
            superAdminCount,
            totalAccounts,
            accountsByPlatform,
            totalPosts,
            publishedPosts,
            scheduledPosts,
            failedPosts,
            platformConfigs
        ] = await Promise.all([
            User.countDocuments(),
            User.countDocuments({ status: "active" }),
            User.countDocuments({ status: "suspended" }),
            User.countDocuments({ role: ROLES.SUPER_ADMIN }),
            SocialAccount.countDocuments(),
            SocialAccount.aggregate([{ $group: { _id: "$platform", count: { $sum: 1 } } }]),
            Post.countDocuments(),
            Post.countDocuments({ status: "published" }),
            Post.countDocuments({ status: "scheduled" }) + ScheduledPost.countDocuments({ status: { $in: ["pending", "processing"] } }),
            Post.countDocuments({ status: "failed" }) + ScheduledPost.countDocuments({ status: "failed" }),
            PlatformConfiguration.find().lean()
        ]);

        const platformMap = new Map(platformConfigs.map((c) => [c.platform, c.status]));
        const activePlatforms = [...platformMap.values()].filter((s) => s === "ACTIVE").length;
        const maintenancePlatforms = [...platformMap.values()].filter((s) => s === "MAINTENANCE").length;

        res.status(200).json({
            success: true,
            overview: {
                totalUsers,
                activeUsers,
                suspendedUsers,
                superAdminCount,
                totalConnectedAccounts: totalAccounts,
                accountsByPlatform: Object.fromEntries(accountsByPlatform.map((a) => [a._id, a.count])),
                totalPosts,
                publishedPosts,
                scheduledPosts,
                failedPosts,
                activePlatforms,
                maintenancePlatforms
            }
        });
    } catch (error) {
        console.error("[Admin Overview Error]:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

// =====================================================
// GET /api/admin/users?role=&status=&search=&limit=&offset=
// =====================================================
export const listUsers = async (req, res) => {
    try {
        const { role, status, search } = req.query;
        const limit = Math.min(parseInt(req.query.limit) || 100, 200);
        const offset = parseInt(req.query.offset) || 0;

        const filter = {};
        if (role) filter.role = String(role).toUpperCase();
        if (status) filter.status = String(status).toLowerCase();
        if (search) filter.$or = [
            { name: { $regex: search, $options: "i" } },
            { email: { $regex: search, $options: "i" } }
        ];

        const [users, total] = await Promise.all([
            User.find(filter)
                .select("-password")
                .sort({ createdAt: -1 })
                .skip(offset)
                .limit(limit)
                .lean(),
            User.countDocuments(filter)
        ]);

        res.status(200).json({
            success: true,
            total,
            users: users.map((u) => ({
                id: u._id,
                name: u.name,
                email: u.email,
                role: u.role,
                status: u.status,
                image: u.image,
                createdAt: u.createdAt,
                lastRoleChange: u.roleChangedAt || null
            }))
        });
    } catch (error) {
        console.error("[List Users Error]:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

// =====================================================
// PATCH /api/admin/users/:id/role  { role }
// Assign SUPER_ADMIN / ADMIN. Guards against locking the
// platform out: the last SUPER_ADMIN cannot be demoted.
// =====================================================
export const setUserRole = async (req, res) => {
    try {
        const targetRole = String(req.body?.role || "").toUpperCase();
        if (!isValidRole(targetRole)) {
            return res.status(400).json({ success: false, message: "role must be SUPER_ADMIN or ADMIN" });
        }

        const target = await User.findById(req.params.id);
        if (!target) return res.status(404).json({ success: false, message: "User not found" });

        if (target.role === ROLES.SUPER_ADMIN && target.status === "active" &&
            targetRole !== ROLES.SUPER_ADMIN &&
            String(target._id) !== String(req.user._id)) {
            const superAdmins = await User.countDocuments({ role: ROLES.SUPER_ADMIN, status: "active" });
            if (superAdmins <= 1) {
                return res.status(409).json({ success: false, message: "Cannot demote the last active SUPER_ADMIN." });
            }
        }

        target.role = targetRole;
        target.roleGrantedBy = String(req.user._id);
        target.roleChangedAt = new Date();
        await target.save();

        res.status(200).json({
            success: true,
            message: `${target.email} is now ${targetRole}`,
            user: { id: target._id, email: target.email, role: target.role }
        });
    } catch (error) {
        console.error("[Set User Role Error]:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

// =====================================================
// PATCH /api/admin/users/:id/status  { status: "active" | "suspended" }
// Suspend/activate a user. A suspended user is refused by
// the auth middleware on their next request (no token wipes
// needed — their session simply stops working).
// =====================================================
export const setUserStatus = async (req, res) => {
    try {
        const status = String(req.body?.status || "").toLowerCase();
        if (!["active", "suspended"].includes(status)) {
            return res.status(400).json({ success: false, message: 'status must be "active" or "suspended"' });
        }

        if (String(req.params.id) === String(req.user._id)) {
            return res.status(400).json({ success: false, message: "You cannot change your own status from here." });
        }

        const target = await User.findById(req.params.id);
        if (!target) return res.status(404).json({ success: false, message: "User not found" });

        // Never let the last active SUPER_ADMIN get suspended.
        if (status === "suspended" && target.role === ROLES.SUPER_ADMIN) {
            const activeSuperAdmins = await User.countDocuments({ role: ROLES.SUPER_ADMIN, status: "active" });
            if (activeSuperAdmins <= 1) {
                return res.status(409).json({ success: false, message: "Cannot suspend the last active SUPER_ADMIN." });
            }
        }

        target.status = status;
        await target.save();

        res.status(200).json({
            success: true,
            message: `${target.email} is now ${status}`,
            user: { id: target._id, email: target.email, role: target.role, status: target.status }
        });
    } catch (error) {
        console.error("[Set User Status Error]:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

export default { getAdminOverview, listUsers, setUserRole, setUserStatus };
