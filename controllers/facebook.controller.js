import axios from "axios";
import crypto from "crypto";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";

import SocialAccount from "../models/socialAccount.model.js";

dotenv.config();

const GRAPH_API_VERSION =
    process.env.FACEBOOK_API_VERSION || "v25.0";

const GRAPH_URL =
    `https://graph.facebook.com/${GRAPH_API_VERSION}`;

/**
 * The OAuth callback can run on a DIFFERENT Vercel function instance than the
 * /connect request (serverless), so any state that must survive the round-trip
 * is carried inside a signed `state` token instead of app.locals. app.locals
 * is still written for in-memory (single-process) development.
 */
function buildOAuthState(payload) {
    return jwt.sign(
        { ...payload, n: crypto.randomBytes(8).toString("hex") },
        process.env.JWT_SECRET,
        { expiresIn: "10m" }
    );
}

function readOAuthState(state) {
    if (!state) return null;
    try {
        return jwt.verify(state, process.env.JWT_SECRET);
    } catch {
        return null;
    }
}

/**
 * Resolve the redirect_uri the Meta app will bounce back to.
 * In deployments the request host is authoritative (each Vercel deploy has its
 * own hostname); stale env values pointing at old deploy hosts are ignored.
 * Local development falls back to the configured env var, if any.
 */
function resolveRedirectUri(req, { mobile }) {
    const host = req.headers.host || "localhost:8000";
    const isLocal = /localhost|127\.0\.0\.1/.test(host);
    if (isLocal) {
        return (
            (mobile ? process.env.FACEBOOK_MOBILE_REDIRECT_URI : process.env.FACEBOOK_REDIRECT_URI) ||
            `http://${host}/api/social/facebook/callback`
        );
    }
    const proto = req.headers["x-forwarded-proto"] || "https";
    return `${proto.split(",")[0]}://${host}/api/social/facebook/callback`;
}

function frontendConnectUrl(req, query) {
    const frontendUrl = process.env.FRONTEND_URL || "https://social-sync-frontend.vercel.app";
    return `${frontendUrl}/dashboard/connect?${query}`;
}

// =====================================================
// GET FACEBOOK LOGIN URL
// GET /api/social/facebook/connect
// =====================================================

export const connectFacebook = (req, res) => {
    try {
        const token = req.query?.token;
        const isMobileFlow = req.query?.mobile === "1";

        // A signed session token is required: without it the callback cannot
        // attribute the connection to a user and would silently create a
        // ghost account that can never publish.
        let userId = null;
        if (token) {
            try {
                const decoded = jwt.verify(token, process.env.JWT_SECRET);
                userId = decoded?.id?.toString();
            } catch {
                return res.status(401).json({
                    success: false,
                    message: "Invalid or expired CortexAI session. Log in again and reconnect Facebook."
                });
            }
        }
        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "A valid session token is required to connect Facebook."
            });
        }

        const redirectUri = resolveRedirectUri(req, { mobile: isMobileFlow });

        const state = buildOAuthState({ userId, mobile: isMobileFlow, redirectUri });

        req.app.locals.facebookOAuth = { state, userId, redirectUri };

        const params = new URLSearchParams({
            client_id: process.env.FACEBOOK_APP_ID,
            redirect_uri: redirectUri,
            state,
            scope: [
                "pages_show_list",
                "pages_read_engagement",
                "pages_read_user_content",
                "pages_manage_posts",
                "pages_manage_engagement",
                "pages_manage_metadata",
                "publish_video",
                "read_insights",
                "business_management"
            ].join(",")
        });

        const authUrl =
            `https://www.facebook.com/${GRAPH_API_VERSION}/dialog/oauth?${params.toString()}`;

        console.log("Facebook OAuth URL built for user", userId, "redirect", redirectUri);

        return res.redirect(authUrl);
    } catch (error) {
        console.error("Facebook Connect Error:", error);
        return res.status(500).json({
            success: false,
            message: "Facebook connect failed",
            error: error.message
        });
    }
};

// =====================================================
// FACEBOOK CALLBACK
// GET /api/social/facebook/callback
// =====================================================

export const facebookCallback = async (req, res) => {
    const { code, state, error, error_description } = req.query;

    if (error) {
        const friendly = error_description || error;
        return res.redirect(frontendConnectUrl(req,
            `error=${encodeURIComponent(`Facebook authorization denied: ${friendly}`)}`));
    }

    if (!code) {
        return res.status(400).json({ success: false, message: "Authorization code missing" });
    }

    // Recover the caller from the signed state. app.locals only survives on a
    // single in-memory instance (local dev); the signed state is authoritative.
    let savedOAuth = req.app.locals?.facebookOAuth || null;
    if (savedOAuth?.state && savedOAuth.state !== state) savedOAuth = null;

    const stateData = readOAuthState(state);
    const userId = stateData?.userId || (savedOAuth && stateData ? stateData.userId : null);
    const redirectUri = stateData?.redirectUri || savedOAuth?.redirectUri;

    if (!userId || !redirectUri) {
        console.warn("Facebook callback: could not resolve user from signed state");
        return res.redirect(frontendConnectUrl(req,
            `error=${encodeURIComponent("Your CortexAI session could not be verified. Log in again and reconnect Facebook.")}`));
    }

    try {
        // =================================================
        // EXCHANGE CODE FOR USER ACCESS TOKEN
        // =================================================
        const tokenResponse = await axios.get(`${GRAPH_URL}/oauth/access_token`, {
            params: {
                client_id: process.env.FACEBOOK_APP_ID,
                client_secret: process.env.FACEBOOK_APP_SECRET,
                redirect_uri: redirectUri,
                code
            }
        });

        const userAccessToken = tokenResponse.data.access_token;
        const tokenExpiresAt = tokenResponse.data.expires
            ? new Date(Date.now() + tokenResponse.data.expires * 1000)
            : null;

        console.log("Facebook User Access Token received");

        // =================================================
        // GET USER
        // =================================================
        const userResponse = await axios.get(`${GRAPH_URL}/me`, {
            params: {
                fields: "id,name,picture",
                access_token: userAccessToken
            }
        });

        const facebookUser = userResponse.data;

        // =================================================
        // GET PAGES + PAGE ACCESS TOKENS
        // =================================================
        let pages = [];
        try {
            const pagesResponse = await axios.get(`${GRAPH_URL}/me/accounts`, {
                params: {
                    fields: ["id", "name", "access_token", "category", "tasks", "picture"].join(","),
                    access_token: userAccessToken
                }
            });
            pages = pagesResponse.data?.data || [];
        } catch (pagesErr) {
            console.warn("Facebook /me/accounts warning:",
                pagesErr.response?.data?.error?.message || pagesErr.message);
        }

        console.log("Facebook Pages:", pages.map((p) => p.name));

        // =================================================
        // SAVE ACCOUNT ATTRIBUTED TO THE CALLING USER
        // =================================================
        await SocialAccount.findOneAndUpdate(
            { userId, platform: "facebook" },
            {
                userId,
                platform: "facebook",
                platformUserId: facebookUser.id,
                name: facebookUser.name,
                profileImage: facebookUser.picture?.data?.url,
                accessToken: userAccessToken,
                tokenExpiresAt,
                status: "active",
                metadata: { facebookUser, pages }
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        delete req.app.locals.facebookOAuth;

        if (pages.length === 0) {
            return res.redirect(frontendConnectUrl(req,
                `connected=facebook&name=${encodeURIComponent(facebookUser.name || "Facebook")}` +
                `&warning=${encodeURIComponent("Facebook connected, but no Pages were found. Publishing needs a Page — create one and use 'Sync pages' in CortexAI's Connected screen.")}`));
        }

        return res.redirect(frontendConnectUrl(req,
            `connected=facebook&name=${encodeURIComponent(facebookUser.name || "Facebook")}`));
    } catch (error) {
        const graphErr = error.response?.data?.error;
        const code = graphErr?.code;
        let message = error.message || "Facebook connection failed";
        if (code === 190 || code === 200 || code === 2003) {
            message = "Facebook session expired or permissions insufficient — reconnect and approve the Page permissions.";
        } else if (graphErr?.message) {
            message = `Facebook rejected the request: ${graphErr.message} (error code ${code ?? "unknown"})`;
        }
        console.error("Facebook Callback Error:", message);
        return res.redirect(frontendConnectUrl(req,
            `error=${encodeURIComponent(message)}`));
    }
};

export default {
    connectFacebook,
    facebookCallback
};
