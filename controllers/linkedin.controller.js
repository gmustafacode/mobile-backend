import axios from "axios";
import jwt from "jsonwebtoken";
import SocialAccount from "../models/socialAccount.model.js";
import User from "../models/user.model.js";
import { getLinkedInAccount, withTokenRefresh } from "./linkedin/helpers.js";


// =====================================================
// TEMP USER
// =====================================================

const TEMP_USER_ID = "temp-user-001";
const DEPLOYED_API_URL = "https://mobile-backend-omega.vercel.app";
const DEPLOYED_FRONTEND_URL = "https://www.socialsync.developersphere.dev";
const linkedinRedirectUri =
    process.env.LINKEDIN_REDIRECT_URI ||
    `${DEPLOYED_API_URL}/api/social/linkedin/callback`;


// =====================================================
// CONNECT LINKEDIN
// GET /api/social/linkedin/connect
// =====================================================

export const connectLinkedIn = (req, res) => {
    try {
        const token = req.query.token || req.headers.authorization?.split(" ")[1] || "";
        const state = token;

        const params = new URLSearchParams({
            response_type: "code",
            client_id: process.env.LINKEDIN_CLIENT_ID,
            redirect_uri: linkedinRedirectUri,
            scope: "openid profile email w_member_social offline_access",
            state: state
        });

        const linkedinUrl = `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
        return res.redirect(linkedinUrl);
    } catch (error) {
        console.error("LinkedIn Connect Error:", error.message);
        return res.status(500).json({
            success: false,
            message: "Failed to connect LinkedIn"
        });
    }
};

// =====================================================
// LINKEDIN CALLBACK
// GET /api/social/linkedin/callback
// =====================================================

export const linkedInCallback = async (req, res) => {
    const frontendUrl = process.env.FRONTEND_URL || DEPLOYED_FRONTEND_URL;
    try {
        const { code, error, error_description, state } = req.query;

        if (error) {
            console.error("LinkedIn OAuth Error:", error, error_description);
            return res.redirect(`${frontendUrl}/dashboard/connect?error=${encodeURIComponent(error_description || error)}`);
        }

        if (!code) {
            return res.redirect(`${frontendUrl}/dashboard/connect?error=Authorization+code+missing`);
        }

        const params = new URLSearchParams({
            grant_type: "authorization_code",
            code,
            client_id: process.env.LINKEDIN_CLIENT_ID,
            client_secret: process.env.LINKEDIN_CLIENT_SECRET,
            redirect_uri: linkedinRedirectUri
        });

        const tokenResponse = await axios.post(
            "https://www.linkedin.com/oauth/v2/accessToken",
            params,
            {
                headers: {
                    "Content-Type": "application/x-www-form-urlencoded"
                }
            }
        );

        const { access_token, refresh_token, expires_in } = tokenResponse.data;
        if (!access_token) {
            const detail = tokenResponse.data?.error_description || tokenResponse.data?.error || "unknown error";
            console.error("LinkedIn token exchange failed:", detail);
            return res.redirect(`${frontendUrl}/dashboard/connect?error=${encodeURIComponent(`LinkedIn token exchange failed: ${detail}`)}`);
        }

        // GET LINKEDIN PROFILE
        const userResponse = await axios.get(
            "https://api.linkedin.com/v2/userinfo",
            {
                headers: {
                    Authorization: `Bearer ${access_token}`
                }
            }
        );

        const linkedinUser = userResponse.data;
        console.log("LinkedIn User:", linkedinUser);

        // RESOLVE USER ID
        let resolvedUserId = req.userId?.toString() || null;
        if (!resolvedUserId && state) {
            try {
                const decoded = jwt.verify(state, process.env.JWT_SECRET);
                if (decoded?.id) resolvedUserId = decoded.id;
            } catch (e) {
                if (state.length === 24) resolvedUserId = state;
            }
        }

        // Try matching by email
        if (!resolvedUserId) return res.status(401).json({ success: false, message: "Unauthenticated" });

        let expiresAt = null;
        if (expires_in) {
            expiresAt = new Date(Date.now() + Number(expires_in) * 1000);
        }

        // SAVE LINKEDIN ACCOUNT
        const socialAccount = await SocialAccount.findOneAndUpdate(
            {
                platform: "linkedin",
                userId: resolvedUserId,
                platformUserId: linkedinUser.sub
            },
            {
                userId: resolvedUserId,
                platform: "linkedin",
                platformUserId: linkedinUser.sub,
                accessToken: access_token,
                refreshToken: refresh_token,
                expiresIn: expires_in,
                expiresAt: expiresAt,
                tokenExpiresAt: expiresAt,
                name: linkedinUser.name,
                username: linkedinUser.name,
                email: linkedinUser.email,
                picture: linkedinUser.picture,
                profileImage: linkedinUser.picture,
                metadata: linkedinUser
            },
            {
                returnDocument: 'after',
                upsert: true,
                setDefaultsOnInsert: true
            }
        );

        console.log("LinkedIn Account Stored:", socialAccount._id, "for user:", resolvedUserId);

        const displayName = linkedinUser.name || "LinkedIn";
        return res.redirect(`${frontendUrl}/dashboard/connect?connected=linkedin&name=${encodeURIComponent(displayName)}`);
    } catch (error) {
        console.error("LinkedIn OAuth Error:", error.message);
        return res.redirect(`${frontendUrl}/dashboard/connect?error=${encodeURIComponent(error.response?.data?.error_description || error.message || 'LinkedIn connection failed')}`);
    }
};


// =====================================================
// GET LINKEDIN ACCOUNT
// GET /api/social/linkedin/me
// =====================================================

export const getLinkedInProfile = async (req, res) => {

    try {
        const result = await withTokenRefresh(req, async (linkedInData) => {
            const { account, accessToken } = linkedInData;

            // Call LinkedIn userinfo with valid token
            const response = await axios.get(
                "https://api.linkedin.com/v2/userinfo",
                {
                    headers: {
                        Authorization: `Bearer ${accessToken}`
                    }
                }
            );

            const linkedinUser = response.data;

            return {
                id: account._id,
                platform: account.platform,
                platformUserId: account.platformUserId,
                name: linkedinUser.name,
                given_name: linkedinUser.given_name,
                family_name: linkedinUser.family_name,
                email: linkedinUser.email || null,
                picture: linkedinUser.picture || null,
                locale: linkedinUser.locale || null
            };
        });

        return res.json({
            success: true,
            message: "LinkedIn account data fetched successfully",
            account: result
        });
    } catch (error) {
        console.error("LinkedIn Get Account Error:", error.response?.data || error.message);

        // Handle reauth required error
        if (error.code === "LINKEDIN_REAUTH_REQUIRED") {
            return res.status(401).json({
                success: false,
                code: "LINKEDIN_REAUTH_REQUIRED",
                message: error.message,
                requiresReconnect: true
            });
        }

        if (error.code === "LINKEDIN_NOT_CONNECTED") {
            return res.status(404).json({
                success: false,
                message: error.message
            });
        }

        if (error.response?.status === 401) {
            return res.status(401).json({
                success: false,
                message: "LinkedIn access token is invalid or expired",
                error: error.response?.data
            });
        }

        return res.status(500).json({
            success: false,
            message: "Failed to fetch LinkedIn account",
            error: error.response?.data || error.message
        });
    }
};