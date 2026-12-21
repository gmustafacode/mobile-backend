import mongoose from "mongoose";
import { ROLES, DEFAULT_ROLE } from "../lib/rbac.js";

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String },
    emailVerified: { type: Date, default: null },
    image: { type: String, default: null },
    providers: [{
        provider: { type: String, enum: ['email', 'google', 'github'], required: true },
        providerId: { type: String, required: true },
        linkedAt: { type: Date, default: Date.now }
    }],
    googleId: { type: String, default: null },
    githubId: { type: String, default: null },
    // ---- RBAC fields ----
    role: {
        type: String,
        enum: Object.values(ROLES),
        default: DEFAULT_ROLE,
    },
    // Workspace/business association: each user belongs to exactly one
    // business workspace. The creator's user id owns the workspace.
    workspace: {
        owner: { type: String, default: null },   // user id that created the workspace
        name: { type: String, default: null },
    },
    // Account status: "active" | "suspended"
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    // Role assignment metadata
    roleGrantedBy: { type: String, default: null }, // user id that last changed the role
    roleChangedAt: { type: Date, default: null },
}, { timestamps: true });

userSchema.index({ 'providers.provider': 1, 'providers.providerId': 1 }, { unique: true, sparse: true });

// Existing users keep working: on creation the schema default assigns
// BUSINESS_OWNER when no role is supplied.
export default mongoose.model("User", userSchema);
