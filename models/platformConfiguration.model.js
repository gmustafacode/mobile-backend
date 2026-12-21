import mongoose from "mongoose";

// PlatformConfiguration — single source of truth for per-platform
// operational status. SUPER_ADMIN may activate/freeze each platform
// independently. ADMIN may NOT override.
//
// Example statuses:
//   Facebook:   ACTIVE
//   Instagram:  MAINTENANCE
//   LinkedIn:   ACTIVE
//   X:          ACTIVE
const platformConfigurationSchema = new mongoose.Schema({
    platform: { type: String, required: true, unique: true, index: true },
    status: { type: String, enum: ["ACTIVE", "MAINTENANCE"], default: "ACTIVE", required: true },
    maintenanceMessage: { type: String, default: null },
    updatedBy: { type: String, default: null }, // user id who last changed the status
    updatedAt: { type: Date, default: Date.now },
}, { timestamps: true });

export default mongoose.model("PlatformConfiguration", platformConfigurationSchema);
