import User from "../models/user.model.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { ROLES, DEFAULT_ROLE, PROTECTED_ROLES, effectivePermissions } from "../lib/rbac.js";

function authResponse(user, token) {
    const { role, permissions } = effectivePermissions(user);
    return {
        user: {
            id: user._id,
            name: user.name,
            email: user.email,
            image: user.image,
            providers: user.providers,
            role,
            permissions,
            status: user.status || "active",
            workspace: user.workspace || null,
        },
        token,
    };
}

export const register = async (req, res) => {
    try {
        const name = req.body.name?.trim();
        const email = req.body.email?.trim().toLowerCase();
        const password = req.body.password;
        if (!name || !email || !password || password.length < 6) {
            return res.status(400).json({ message: "Name, email and a password of at least 6 characters are required" });
        }
        const existingUser = await User.findOne({ email });

        if (existingUser) return res.status(400).json({ message: "User already exists" });

        const hashedPassword = await bcrypt.hash(password, 12);
        // A new registration creates the user's own workspace.
        // The role is fixed to ADMIN — clients can never choose SUPER_ADMIN / ADMIN at registration time.
        // Do not allow SUPER_ADMIN at registration.
        const newUser = await User.create({
            name,
            email,
            password: hashedPassword,
            role: DEFAULT_ROLE,
            workspace: { owner: "self", name },
            providers: [{ provider: 'email', providerId: email }]
        });
        // workspace.owner now points to the real id.
        const saved = await User.findByIdAndUpdate(newUser._id,
            { $set: { "workspace.owner": newUser._id.toString() } },
            { new: true },
        );

        const token = jwt.sign({ id: saved._id }, process.env.JWT_SECRET, { expiresIn: "7d" });

        res.status(201).json(authResponse(saved, token));
    } catch (error) {
        if (error?.code === 11000) return res.status(409).json({ message: "User already exists" });
        res.status(500).json({ message: "Something went wrong", error: error.message });
    }
};

export const login = async (req, res) => {
    try {
        const email = req.body.email?.trim().toLowerCase();
        const password = req.body.password;
        if (!email || !password) return res.status(400).json({ message: "Email and password are required" });
        const user = await User.findOne({ email });

        if (!user) return res.status(404).json({ message: "User not found" });

        if (!user.password) {
            return res.status(400).json({ message: "This account uses social login. Please use the appropriate provider." });
        }

        if (user.status === "suspended") {
            return res.status(403).json({ message: "Account is suspended. Contact your administrator.", code: "ACCOUNT_SUSPENDED" });
        }

        const isPasswordCorrect = await bcrypt.compare(password, user.password);
        if (!isPasswordCorrect) return res.status(400).json({ message: "Invalid credentials" });

        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "7d" });

        res.status(200).json(authResponse(user, token));
    } catch (error) {
        res.status(500).json({ message: "Something went wrong", error: error.message });
    }
};
