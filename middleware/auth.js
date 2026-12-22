import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/user.model.js";

// authenticateUser (authMiddleware) — verifies the JWT, attaches the
// authenticated user document to req.user and keeps req.userId for
// backward compatibility with existing controllers.
//
// The user document is only looked up while the database is reachable.
// When it is not (or the id no longer exists), req.user stays null: the
// permission-aware middleware then fails closed with 401/403, while the
// legacy controllers keep working exactly as before via req.userId.
const authMiddleware = async (req, res, next) => {
    try {
        const token = req.headers.authorization?.split(" ")[1];
        if (!token) return res.status(401).json({ message: "Unauthenticated" });

        const decodedData = jwt.verify(token, process.env.JWT_SECRET);
        const userId = decodedData?.id || decodedData?._id || decodedData?.userId;
        if (!userId) return res.status(401).json({ message: "Unauthenticated" });
        req.userId = userId.toString();
        req.user = null;

        if (mongoose.connection.readyState === 1) {
            const user = await User.findById(req.userId).catch(() => null);
            if (!user) return res.status(401).json({ message: "Token expired or invalid", code: "USER_NOT_FOUND" });
            if (user.status === "suspended") {
                return res.status(403).json({ message: "Account is suspended. Contact your administrator.", code: "ACCOUNT_SUSPENDED" });
            }
            req.user = user;
        } else {
            // JWT is valid but the DB is not connected yet (Vercel cold start /
            // deploy window). The token must NOT be treated as invalid — the
            // client wipes its session on 401. 503 tells it to keep the
            // token and retry in a few seconds.
            return res.status(503).json({ message: "Service temporarily unavailable", code: "DB_UNAVAILABLE", retryable: true });
        }
        next();
    } catch (error) {
        res.status(401).json({ message: "Token expired or invalid", error: error.message });
    }
};

export const authenticateUser = authMiddleware;
export default authMiddleware;
