import axios from "axios";
import SocialAccount from "../../models/socialAccount.model.js";
import LinkedInPost from "../../models/linkedinPost.model.js";
import Post from "../../models/post.model.js";
import User from "../../models/user.model.js";

/**
 * In-memory lock to prevent race conditions during token refresh.
 * Key: userId, Value: Promise that resolves when refresh is complete.
 */
const refreshLocks = new Map();

/**
 * Returns true if the stored token's expiry (if any) is at/past now.
 */
export function isLinkedInTokenExpired(account) {
    if (!account?.tokenExpiresAt) return false;
    return new Date(account.tokenExpiresAt).getTime() <= Date.now() + 60_000;
}

/**
 * Refreshes the LinkedIn access token using the stored refresh token and
 * persists the new tokens back to the account. Throws a descriptive error
 * when no refresh token is available (user must reconnect).
 * Uses an in-memory lock to prevent race conditions during concurrent refresh attempts.
 */
export async function refreshLinkedInAccessToken(account) {
    if (!account?.refreshToken) {
        const err = new Error(
            "Your LinkedIn connection has expired and cannot be refreshed automatically. Please reconnect LinkedIn from the Connect screen."
        );
        err.code = "LINKEDIN_TOKEN_EXPIRED";
        throw err;
    }

    const userId = account.userId?.toString();

    // Check if there's already a refresh in progress for this user
    const existingLock = refreshLocks.get(userId);
    if (existingLock) {
        // Wait for the existing refresh to complete
        try {
            await existingLock;
        } catch (lockError) {
            // Previous refresh failed, we'll try our own
        }
        // After waiting, re-fetch the account to get updated tokens
        const updatedAccount = await SocialAccount.findById(account._id);
        if (updatedAccount && !isLinkedInTokenExpired(updatedAccount)) {
            return updatedAccount.accessToken;
        }
        // If still expired, proceed with our own refresh
    }

    // Create a new lock for this refresh operation
    let resolveLock;
    let rejectLock;
    const lockPromise = new Promise((resolve, reject) => {
        resolveLock = resolve;
        rejectLock = reject;
    });
    refreshLocks.set(userId, lockPromise);

    try {
        const params = new URLSearchParams({
            grant_type: "refresh_token",
            refresh_token: account.refreshToken,
        });

        const res = await axios.post(
            "https://www.linkedin.com/oauth/v2/accessToken",
            params,
            { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
        );

        const { access_token, refresh_token, expires_in } = res.data;
        if (!access_token) {
            const err = new Error(
                "LinkedIn token refresh failed: " + (res.data?.error_description || res.data?.error || "unknown error")
            );
            err.code = "LINKEDIN_TOKEN_REFRESH_FAILED";
            throw err;
        }

        await account.updateOne({
            accessToken: access_token,
            refreshToken: refresh_token || account.refreshToken,
            tokenExpiresAt: expires_in ? new Date(Date.now() + Number(expires_in) * 1000) : null,
        });
        account.accessToken = access_token;
        account.refreshToken = refresh_token || account.refreshToken;

        resolveLock(access_token);
        return access_token;
    } catch (error) {
        rejectLock(error);
        throw error;
    } finally {
        refreshLocks.delete(userId);
    }
}

/**
 * Resolves the authenticated LinkedIn social account from the request and
 * returns a valid access token, refreshing it first when the stored token
 * is (or is about to be) expired.
 */
export async function getLinkedInAccount(req) {
    let userId = req.userId?.toString();

    if (!userId) return null;
    const account = await SocialAccount.findOne({ platform: "linkedin", userId });

    if (!account) {
        return null;
    }

    // Ensure author URN is properly formatted, avoiding double-prefixing
    const author = account.platformUserId.startsWith("urn:li:person:")
        ? account.platformUserId
        : `urn:li:person:${account.platformUserId}`;

    let accessToken = account.accessToken;
    if (isLinkedInTokenExpired(account)) {
        try {
            accessToken = await refreshLinkedInAccessToken(account);
        } catch (refreshError) {
            // Surface a clear, actionable error instead of a raw LinkedIn 401.
            const err = new Error(
                refreshError.code === "LINKEDIN_TOKEN_EXPIRED"
                    ? refreshError.message
                    : "LinkedIn session is no longer valid. Please reconnect LinkedIn from the Connect screen."
            );
            err.code = refreshError.code || "LINKEDIN_TOKEN_EXPIRED";
            throw err;
        }
    }

    return {
        account,
        userId,
        author,
        accessToken,
        version: process.env.LINKEDIN_VERSION || "202611"
    };
}

/**
 * Maps a LinkedIn API / refresh error to a concise, user-facing message.
 * Never leaks tokens.
 */
export function linkedinAuthErrorMessage(error) {
    if (error?.code === "LINKEDIN_TOKEN_EXPIRED") {
        return error.message;
    }
    if (error.response?.status === 401) {
        const detail = error.response.data?.message || "";
        if (/expired/i.test(detail)) {
            return "Your LinkedIn access token has expired. Please reconnect LinkedIn from the Connect screen and try again.";
        }
        return "LinkedIn rejected the request (401). Please reconnect LinkedIn from the Connect screen.";
    }
    return error.response?.data?.message || error.message || "Failed to publish LinkedIn post";
}

/**
 * Records a successfully published post across both LinkedInPost and Post collections.
 */
export async function recordPublishedPost({
    userId,
    socialAccountId,
    platformPostId,
    commentary,
    postType = "text",
    mediaUrls = [],
    content = {}
}) {
    try {
        // 1. Save to LinkedInPost
        await LinkedInPost.create({
            userId,
            socialAccountId,
            linkedinPostId: platformPostId,
            authorUrn: content?.author || "",
            commentary,
            lifecycleState: "PUBLISHED",
            visibility: "PUBLIC",
            publishedAt: new Date(),
            content,
            rawData: { postType, platformPostId }
        });

        // 2. Save to Post model for unified dashboard / queue display
        if (userId) {
            await Post.create({
                userId,
                socialAccountId,
                platform: "linkedin",
                platforms: ["linkedin"],
                postType: postType.toUpperCase(),
                contentText: commentary,
                content: commentary,
                mediaUrls: mediaUrls.filter(Boolean),
                targetType: "FEED",
                visibility: "PUBLIC",
                status: "published",
                platformPostId,
                publishedAt: new Date()
            });
        }
    } catch (err) {
        console.error("Failed to record published post to DB:", err.message);
    }
}

/**
 * Attempts to use the provided access token for a LinkedIn API call.
 * If a 401 error occurs and the token is expired, attempts to refresh and retry once.
 * Returns the result or throws an error with code LINKEDIN_REAUTH_REQUIRED if refresh fails.
 */
export async function withTokenRefresh(req, apiCall) {
    let linkedInData;
    try {
        linkedInData = await getLinkedInAccount(req);
    } catch (error) {
        // getLinkedInAccount throws when the token is expired and cannot be
        // refreshed (no refresh token, or LinkedIn rejected the refresh).
        if (error?.code === "LINKEDIN_TOKEN_EXPIRED" || error?.code === "LINKEDIN_TOKEN_REFRESH_FAILED") {
            const err = new Error(
                "Your LinkedIn connection has expired. Please reconnect your LinkedIn account."
            );
            err.code = "LINKEDIN_REAUTH_REQUIRED";
            err.requiresReconnect = true;
            throw err;
        }
        throw error;
    }
    if (!linkedInData) {
        const err = new Error("LinkedIn account not connected");
        err.code = "LINKEDIN_NOT_CONNECTED";
        throw err;
    }

    try {
        return await apiCall(linkedInData);
    } catch (error) {
        // Check if it's a 401 error that might be due to token expiration
        if (error.response?.status === 401) {
            const detail = error.response?.data?.message || error.response?.data?.error || "";
            if (/expired|invalid|access_denied|unauthorized/i.test(detail)) {
                // The token may be valid per the stored expiry but rejected by
                // LinkedIn (clock drift / revocation). Force a refresh and retry once.
                try {
                    // Re-fetch so we use the newest tokens from the DB
                    // (a concurrent request may have already refreshed).
                    const freshAccount = await SocialAccount.findById(linkedInData.account._id);
                    if (!freshAccount) throw new Error("LinkedIn account no longer exists");
                    const freshToken = await refreshLinkedInAccessToken(freshAccount);
                    const retried = {
                        ...linkedInData,
                        account: freshAccount,
                        accessToken: freshToken,
                        author: freshAccount.platformUserId.startsWith("urn:li:person:")
                            ? freshAccount.platformUserId
                            : `urn:li:person:${freshAccount.platformUserId}`,
                    };
                    return await apiCall(retried);
                } catch (refreshError) {
                    // Refresh failed (no refresh token, or LinkedIn rejected it).
                    // Mark the account as requiring reconnection and surface a clear error.
                    try {
                        await linkedInData.account.updateOne({ status: "expired" });
                    } catch { /* ignore status-marking failure */ }
                    const err = new Error(
                        "Your LinkedIn connection has expired. Please reconnect your LinkedIn account."
                    );
                    err.code = "LINKEDIN_REAUTH_REQUIRED";
                    err.requiresReconnect = true;
                    throw err;
                }
            }
        }
        throw error;
    }
}
