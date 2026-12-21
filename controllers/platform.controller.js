import PlatformConfiguration from "../models/platformConfiguration.model.js";
import { ROLES } from "../lib/rbac.js";

// Supported platforms in CortexAI. Only platforms that have actual backend
// integration should be listed.
export const SUPPORTED_PLATFORMS = [
    { key: "facebook", label: "Facebook", icon: "logo-facebook" },
    { key: "instagram", label: "Instagram", icon: "logo-instagram" },
    { key: "linkedin", label: "LinkedIn", icon: "logo-linkedin" },
    { key: "x", label: "X / Twitter", icon: "logo-x" },
];

// Ensure every supported platform has a configuration record on first boot.
export const ensurePlatformConfigs = async () => {
    for (const p of SUPPORTED_PLATFORMS) {
        await PlatformConfiguration.findOneAndUpdate(
            { platform: p.key },
            { $setOnInsert: { platform: p.key, status: "ACTIVE", maintenanceMessage: null } },
            { upsert: true, new: true },
        );
    }
};

// GET /api/admin/platforms
export const getPlatforms = async (req, res) => {
    try {
        const configs = await PlatformConfiguration.find({}).lean();
        const map = new Map(configs.map((c) => [c.platform, c]));
        const platforms = SUPPORTED_PLATFORMS.map((p) => {
            const c = map.get(p.key) || { status: "ACTIVE", maintenanceMessage: null, updatedAt: null, updatedBy: null };
            return {
                key: p.key,
                label: p.label,
                icon: p.icon,
                status: c.status,
                maintenanceMessage: c.maintenanceMessage || null,
                updatedAt: c.updatedAt,
                updatedBy: c.updatedBy,
            };
        });
        res.status(200).json({ success: true, platforms });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/admin/platforms/:platform
export const getPlatform = async (req, res) => {
    try {
        const { platform } = req.params;
        const config = await PlatformConfiguration.findOne({ platform }).lean();
        if (!config) {
            return res.status(404).json({ success: false, message: "Platform not found" });
        }
        res.status(200).json({ success: true, platform: config });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// PATCH /api/admin/platforms/:platform/status  { status: "ACTIVE" | "MAINTENANCE", maintenanceMessage?: string }
export const updatePlatformStatus = async (req, res) => {
    try {
        const { platform } = req.params;
        const { status, maintenanceMessage } = req.body;

        if (!status || !["ACTIVE", "MAINTENANCE"].includes(status)) {
            return res.status(400).json({ success: false, message: "status must be ACTIVE or MAINTENANCE" });
        }

        const config = await PlatformConfiguration.findOneAndUpdate(
            { platform },
            {
                $set: {
                    status,
                    maintenanceMessage: maintenanceMessage || null,
                    updatedBy: req.user?._id?.toString() || null,
                    updatedAt: new Date(),
                },
            },
            { new: true, upsert: true },
        ).lean();

        res.status(200).json({
            success: true,
            platform: {
                key: config.platform,
                status: config.status,
                maintenanceMessage: config.maintenanceMessage,
                updatedAt: config.updatedAt,
                updatedBy: config.updatedBy,
            },
            message: `${platform} set to ${status}.`,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export default { getPlatforms, getPlatform, updatePlatformStatus, ensurePlatformConfigs };
