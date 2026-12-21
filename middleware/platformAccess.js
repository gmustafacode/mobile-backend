import PlatformConfiguration from "../models/platformConfiguration.model.js";

/**
 * isPlatformActive — Helper to check platform status in business logic
 * (services, workers, etc).
 */
export const isPlatformActive = async (platform) => {
    const config = await PlatformConfiguration.findOne({ platform });
    return !config || config.status === "ACTIVE";
};

/**
 * verifyPlatformAccess — middleware to enforce global platform maintenance
 * status before any publishing/scheduling action proceeds.
 */
export const verifyPlatformAccess = (platformParam) => async (req, res, next) => {
    try {
        // Resolve platform from param or request body
        const platform = platformParam || req.body?.platform || req.params?.platform;
        if (!platform) return next(); // Fall through if can't resolve

        const config = await PlatformConfiguration.findOne({ platform: platform.toLowerCase() });
        const isMaintenance = config && config.status === "MAINTENANCE";

        if (!config || !isMaintenance) {
            return next();
        }

        // SUPER_ADMIN can always bypass platform maintenance
        if (req.user?.role === "SUPER_ADMIN") {
            return next();
        }

        return res.status(503).json({
            success: false,
            code: "PLATFORM_MAINTENANCE",
            message: `${platform} is temporarily under maintenance. ${config.maintenanceMessage || ""}`.trim(),
        });
    } catch (error) {
        res.status(500).json({ message: "Platform check failed", error: error.message });
    }
};
