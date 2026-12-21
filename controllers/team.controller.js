import User from "../models/user.model.js";
import TeamMember from "../models/teamMember.model.js";
import { ROLES, PLATFORM_ROLES } from "../lib/rbac.js";
import { validateRoleAssignment } from "../middleware/rbac.js";

// Resolve the workspace owner for the request. Platform roles may target
// another workspace via ?ownerId= (validated against their scope); everyone
// else operates inside their own workspace only.
async function resolveTargetWorkspace(req) {
    const me = req.user;
    if (PLATFORM_ROLES.includes(me.role)) {
        const ownerId = req.query.ownerId ? String(req.query.ownerId) : String(me._id);
        return ownerId;
    }
    return String(me.workspace?.owner || me._id);
}

// GET /api/team/members
export const getTeamMembers = async (req, res) => {
    try {
        const ownerId = await resolveTargetWorkspace(req);
        const members = [];

        const owner = await User.findById(ownerId).select("-password").lean();
        if (owner) {
            members.push({
                id: owner._id,
                name: owner.name,
                email: owner.email,
                image: owner.image,
                role: owner.role || ROLES.BUSINESS_OWNER,
                isOwner: true,
                status: "active",
            });
        }

        const rows = await TeamMember.find({ ownerId }).lean();
        for (const row of rows) {
            const user = await User.findById(row.userId).select("-password").lean().catch(() => null);
            members.push({
                id: row.userId,
                name: user?.name || row.email || "Invited member",
                email: user?.email || row.email || null,
                image: user?.image || null,
                role: user?.role || row.role || ROLES.VIEWER,
                isOwner: false,
                status: user ? "active" : row.status,
            });
        }

        res.status(200).json({ success: true, workspaceOwner: ownerId, members });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/team/invite  { email, role }
export const inviteTeamMember = async (req, res) => {
    try {
        const ownerId = await resolveTargetWorkspace(req);
        const email = String(req.body.email || "").trim().toLowerCase();
        const role = String(req.body.role || "").toUpperCase();
        if (!email || !role) return res.status(400).json({ success: false, message: "email and role are required" });

        const check = await validateRoleAssignment(req, role, null);
        if (!check.ok) return res.status(check.status).json({ success: false, message: check.message, code: check.code });

        // The owner cannot be invited into their own workspace.
        const ownerUser = await User.findById(ownerId);
        if (email === ownerUser.email) {
            return res.status(400).json({ success: false, message: "The workspace owner is already a member." });
        }

        const targetUser = await User.findOne({ email });
        if (targetUser) {
            if (PLATFORM_ROLES.includes(targetUser.role) && !PLATFORM_ROLES.includes(req.user.role)) {
                return res.status(403).json({ success: false, message: "You cannot assign a role below your authority.", code: "FORBIDDEN_ROLE_ASSIGNMENT" });
            }
            targetUser.role = role;
            targetUser.roleGrantedBy = String(req.user._id);
            targetUser.roleChangedAt = new Date();
            targetUser.workspace = { owner: ownerId, name: targetUser.workspace?.name || ownerUser.name };
            await targetUser.save();
        }

        await TeamMember.findOneAndUpdate(
            { ownerId, userId: targetUser?._id || undefined },
            { $set: { role, ownerId, userId: targetUser?._id || email, status: targetUser ? "active" : "invited", invitedBy: String(req.user._id) } },
            { upsert: true, new: true, setDefaultsOnInsert: true },
        );

        res.status(200).json({ success: true, message: targetUser ? "Member updated" : "Invitation created", email, role });
    } catch (error) {
        if (error?.code === 11000) return res.status(409).json({ success: false, message: "That member is already in the workspace" });
        res.status(500).json({ success: false, message: error.message });
    }
};

// PATCH /api/team/members/:id/role  { role }
export const updateMemberRole = async (req, res) => {
    try {
        const ownerId = await resolveTargetWorkspace(req);
        const member = await User.findById(req.params.id).select("-password").lean();
        if (!member) return res.status(404).json({ success: false, message: "Member not found" });

        // The member must belong to this workspace (or be its owner).
        const memberOwner = String(member.workspace?.owner || member._id);
        if (memberOwner !== ownerId && !PLATFORM_ROLES.includes(req.user.role)) {
            return res.status(404).json({ success: false, message: "Member not found in this workspace", code: "WORKSPACE_NOT_FOUND" });
        }

        const role = String(req.body.role || "").toUpperCase();
        const check = await validateRoleAssignment(req, role, member._id);
        if (!check.ok) return res.status(check.status).json({ success: false, message: check.message, code: check.code });

        // A member can never be demoted below the role they grant...
        // i.e. the owner's role cannot be changed by anyone but a platform admin.
        if (memberOwner === ownerId && member._id.toString() === ownerId && !PLATFORM_ROLES.includes(req.user.role)) {
            return res.status(403).json({ success: false, message: "Only a platform administrator may change the owner's role.", code: "FORBIDDEN_ROLE_ASSIGNMENT" });
        }

        const updated = await User.findByIdAndUpdate(
            member._id,
            { $set: { role, roleGrantedBy: String(req.user._id), roleChangedAt: new Date() } },
            { new: true },
        ).select("-password");

        await TeamMember.updateOne({ ownerId, userId: member._id }, { $set: { role } });

        res.status(200).json({ success: true, member: { id: updated._id, name: updated.name, email: updated.email, role: updated.role } });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// DELETE /api/team/members/:id
export const removeTeamMember = async (req, res) => {
    try {
        const ownerId = await resolveTargetWorkspace(req);
        const member = await User.findById(req.params.id).select("-password").lean();
        if (!member) return res.status(404).json({ success: false, message: "Member not found" });

        const memberOwner = String(member.workspace?.owner || member._id);
        if (memberOwner !== ownerId && !PLATFORM_ROLES.includes(req.user.role)) {
            return res.status(404).json({ success: false, message: "Member not found in this workspace", code: "WORKSPACE_NOT_FOUND" });
        }

        // The owner cannot be removed from their own workspace.
        if (member._id.toString() === ownerId) {
            return res.status(400).json({ success: false, message: "The workspace owner cannot be removed." });
        }

        // Non-owners may only manage members with roles below their own authority.
        if (!PLATFORM_ROLES.includes(req.user.role) && PLATFORM_ROLES.includes(member.role)) {
            return res.status(403).json({ success: false, message: "You cannot remove a member with a higher authority.", code: "FORBIDDEN_ROLE_ASSIGNMENT" });
        }

        await TeamMember.deleteOne({ ownerId, userId: member._id });
        await User.updateOne(
            { _id: member._id, workspace: { owner: ownerId } },
            { $set: { workspace: { $unset: true }, role: ROLES.VIEWER, roleGrantedBy: String(req.user._id), roleChangedAt: new Date() } },
        );

        res.status(200).json({ success: true, message: "Member removed from the workspace" });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};
