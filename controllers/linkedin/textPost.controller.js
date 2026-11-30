import axios from "axios";
import { getLinkedInAccount, recordPublishedPost, withTokenRefresh } from "./helpers.js";

// ========================================
// Create LinkedIn Text Post
// POST /api/social/linkedin/post/text
// Body: { text: string } (or { content: string })
// ========================================

export const createLinkedInTextPost = async (req, res) => {
    try {
        const text = req.body.text || req.body.content || req.body.commentary;

        if (!text || !text.trim()) {
            return res.status(400).json({
                success: false,
                message: "Post text is required"
            });
        }

        const result = await withTokenRefresh(req, async (linkedInData) => {
            const { account, author, accessToken, version, userId } = linkedInData;

            const payload = {
                author,
                commentary: text.trim(),
                visibility: "PUBLIC",
                distribution: {
                    feedDistribution: "MAIN_FEED",
                    targetEntities: [],
                    thirdPartyDistributionChannels: []
                },
                lifecycleState: "PUBLISHED"
            };

            const response = await axios.post(
                "https://api.linkedin.com/rest/posts",
                payload,
                {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                        "Content-Type": "application/json",
                        "X-Restli-Protocol-Version": "2.0.0",
                        "LinkedIn-Version": version
                    }
                }
            );

            const postId = response.headers["x-restli-id"] || response.data?.id;

            await recordPublishedPost({
                userId,
                socialAccountId: account._id,
                platformPostId: postId,
                commentary: text.trim(),
                postType: "text",
                content: payload
            });

            return { postId, data: response.data };
        });

        return res.status(201).json({
            success: true,
            message: "LinkedIn text post published successfully",
            postId: result.postId,
            data: result.data
        });
    } catch (error) {
        console.error("LinkedIn Text Post Error:", error.response?.data || error.message);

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

        return res.status(error.response?.status || 500).json({
            success: false,
            message: "Failed to publish LinkedIn text post",
            error: error.response?.data || error.message
        });
    }
};