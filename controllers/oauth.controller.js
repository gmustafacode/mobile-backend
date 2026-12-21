import { OAuth2Client } from "google-auth-library";
import jwt from "jsonwebtoken";
import User from "../models/user.model.js";
import axios from "axios";
import { ROLES, DEFAULT_ROLE, effectivePermissions } from "../lib/rbac.js";

// Attach the user's workspace so every account belongs to exactly one
// business workspace (the owner created it).
async function ensureWorkspace(user) {
    if (!user.workspace?.owner || user.workspace.owner === "self") {
        user.workspace = { owner: user._id.toString(), name: user.name };
        await user.save();
    }
}

// User payload enriched with the effective RBAC context (role + permissions).
function buildRbacUser(user) {
    const { role, permissions } = effectivePermissions(user);
    return {
        id: user._id,
        name: user.name,
        email: user.email,
        image: user.image,
        providers: user.providers,
        role,
        permissions,
        status: user.status || "active",
        workspace: user.workspace || null,
    };
}

const googleClient = new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
);

export const googleAuth = async (req, res) => {
    try {
        const { code, redirectUri } = req.body;
        if (!code) return res.status(400).json({ message: "Authorization code is required" });
        if (!redirectUri) return res.status(400).json({ message: "redirect_uri is required" });

        // Exchange the authorization code for tokens. The redirect URI MUST
        // match the one used in the authorization request.
        const { tokens } = await googleClient.getToken({
            code,
            redirectUri,
        });

        // Verify the ID token (audience, issuer, expiry, signature).
        const ticket = await googleClient.verifyIdToken({
            idToken: tokens.id_token,
            audience: process.env.GOOGLE_CLIENT_ID,
        });

        const payload = ticket.getPayload();
        if (!payload?.email) {
            return res.status(400).json({ message: "Google account has no email" });
        }

        const email = payload.email.toLowerCase();
        const name = payload.name || email.split("@")[0];
        const picture = payload.picture || null;
        const googleId = payload.sub;

        let user = await User.findOne({ email });

        if (user) {
            const hasGoogle = user.providers?.some((p) => p.provider === "google");
            if (!hasGoogle) {
                user.providers = user.providers || [];
                user.providers.push({ provider: "google", providerId: googleId });
                user.googleId = googleId;
                if (!user.name && name) user.name = name;
                if (!user.image && picture) user.image = picture;
                await user.save();
            }
        } else {
            user = await User.create({
                name,
                email,
                emailVerified: new Date(),
                image: picture,
                providers: [{ provider: "google", providerId: googleId }],
                googleId,
            });
            await ensureWorkspace(user);
        }

        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
            expiresIn: "7d",
        });

        res.status(200).json({
            user: buildRbacUser(user),
            token,
        });
    } catch (error) {
        console.error("Google Auth Error:", error.message);
        res.status(500).json({ message: "Google authentication failed", error: error.message });
    }
};

export const githubAuth = async (req, res) => {
    try {
        const { code, redirectUri } = req.body;
        if (!code) return res.status(400).json({ message: "Authorization code is required" });
        if (!redirectUri) return res.status(400).json({ message: "redirect_uri is required" });

        // Exchange the authorization code for an access token (client secret
        // stays on the backend).
        const tokenResponse = await axios.post(
            "https://github.com/login/oauth/access_token",
            {
                client_id: process.env.GITHUB_CLIENT_ID,
                client_secret: process.env.GITHUB_CLIENT_SECRET,
                code,
                redirect_uri: redirectUri,
            },
            { headers: { Accept: "application/json" } }
        );

        const { access_token } = tokenResponse.data;
        if (!access_token) {
            return res
                .status(400)
                .json({ message: "Failed to obtain GitHub access token" });
        }

        const [userRes, emailsRes] = await Promise.all([
            axios.get("https://api.github.com/user", {
                headers: {
                    Authorization: `Bearer ${access_token}`,
                    Accept: "application/vnd.github+json",
                },
            }),
            axios.get("https://api.github.com/user/emails", {
                headers: {
                    Authorization: `Bearer ${access_token}`,
                    Accept: "application/vnd.github+json",
                },
            }),
        ]);

        const githubUser = userRes.data;
        const emails = emailsRes.data;

        // Prefer a primary verified email, then any verified email, then the
        // profile email (which may be null when email is private).
        const primaryEmail =
            emails.find((e) => e.primary && e.verified)?.email ||
            emails.find((e) => e.verified)?.email ||
            githubUser.email;

        if (!primaryEmail) {
            return res.status(400).json({
                message:
                    "GitHub account has no usable email. Please add a verified email on GitHub and try again.",
            });
        }

        const email = primaryEmail.toLowerCase();
        const name = githubUser.name || githubUser.login;
        const picture = githubUser.avatar_url;
        const githubId = String(githubUser.id);

        let user = await User.findOne({ email });

        if (user) {
            const hasGithub = user.providers?.some((p) => p.provider === "github");
            if (!hasGithub) {
                user.providers = user.providers || [];
                user.providers.push({ provider: "github", providerId: githubId });
                user.githubId = githubId;
                if (!user.image && picture) user.image = picture;
                await user.save();
            }
        } else {
            user = await User.create({
                name,
                email,
                emailVerified: new Date(),
                image: picture,
                providers: [{ provider: "github", providerId: githubId }],
                githubId,
            });
            await ensureWorkspace(user);
        }

        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
            expiresIn: "7d",
        });

        res.status(200).json({
            user: buildRbacUser(user),
            token,
        });
    } catch (error) {
        console.error("GitHub Auth Error:", error.message);
        res.status(500).json({ message: "GitHub authentication failed", error: error.message });
    }
};

export const linkAccount = async (req, res) => {
    try {
        const userId = req.userId;
        const { provider, providerId } = req.body;

        if (!provider || !providerId) {
            return res.status(400).json({ message: "Provider and providerId are required" });
        }

        const user = await User.findById(userId);
        if (!user) return res.status(404).json({ message: "User not found" });

        const alreadyLinked = user.providers?.some((p) => p.provider === provider);
        if (alreadyLinked) {
            return res.status(400).json({ message: `${provider} account already linked` });
        }

        const providerIdExists = await User.findOne({
            "providers.provider": provider,
            "providers.providerId": providerId,
        });
        if (providerIdExists && providerIdExists._id.toString() !== userId) {
            return res.status(409).json({
                message: `This ${provider} account is already linked to another user`,
            });
        }

        user.providers = user.providers || [];
        user.providers.push({ provider, providerId });
        if (provider === "google") user.googleId = providerId;
        if (provider === "github") user.githubId = providerId;
        await user.save();

        res.status(200).json({
            message: `${provider} account linked successfully`,
            user: { id: user._id, providers: user.providers },
        });
    } catch (error) {
        console.error("Link Account Error:", error.message);
        res.status(500).json({ message: "Failed to link account", error: error.message });
    }
};

export const getMe = async (req, res) => {
    try {
        const user = await User.findById(req.userId).select("-password").lean();
        if (!user) return res.status(404).json({ message: "User not found" });
        res.status(200).json({
            user: buildRbacUser(user),
        });
    } catch (error) {
        res.status(500).json({ message: "Failed to fetch user", error: error.message });
    }
};
