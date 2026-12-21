import mongoose from "mongoose";

// A user's membership in a business workspace. The workspace is
// identified by its owner's user id (User.workspace.owner).
const teamMemberSchema = new mongoose.Schema({
    ownerId: { type: String, required: true, index: true }, // workspace owner (User._id)
    userId: { type: String, required: true, index: true },  // the member (User._id)
    role: { type: String, default: "VIEWER" },
    status: { type: String, enum: ["active", "invited"], default: "active" },
    email: { type: String, default: null },
    invitedBy: { type: String, default: null },
}, { timestamps: true });

teamMemberSchema.index({ ownerId: 1, userId: 1 }, { unique: true });

export default mongoose.model("TeamMember", teamMemberSchema);
