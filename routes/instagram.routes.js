import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { verifyPlatformAccess } from "../middleware/platformAccess.js";
import { PERMISSIONS } from "../lib/rbac.js";


// OAuth
import {
    connectInstagram,
    instagramCallback
} from "../controllers/instagram.controller.js";


// Account
import {
    getAccount,
    getMedia,
    getSingleMedia
} from "../controllers/instagram/account.controller.js";


// Image
import {
    createImagePost
} from "../controllers/instagram/imagePost.controller.js";


// Video
import {
    createVideoPost
} from "../controllers/instagram/videoPost.controller.js";


// Reel
import {
    createReelPost
} from "../controllers/instagram/reel.controller.js";


// Carousel
import {
    createCarouselPost
} from "../controllers/instagram/carouselPost.controller.js";

import {
    createStory
} from "../controllers/instagram/story.controller.js";


// Container
import {
    getContainerStatus
} from "../controllers/instagram/container.controller.js";


// Delete
import {
    deleteInstagramPost
} from "../controllers/instagram/deletePost.controller.js";


// Comments
import {
    getComments,
    createComment,
    replyToComment,
    deleteComment
} from "../controllers/instagram/comment.controller.js";


// Analytics
import {
    getAccountAnalytics,
    getMediaAnalytics
} from "../controllers/instagram/analytics.controller.js";


// Token
import {
    refreshInstagramToken
} from "../controllers/instagram/token.controller.js";


// Debug
import {
    debugInstagram
} from "../controllers/instagram/debug.controller.js";


const router =
    express.Router();


// =====================================================
// OAUTH
// =====================================================

router.get(
    "/connect",
    connectInstagram
);

router.get(
    "/callback",
    instagramCallback
);

router.use(authMiddleware);


// =====================================================
// ACCOUNT
// =====================================================

router.get(
    "/account",
    authorizePermissions(PERMISSIONS.socialAccounts.read),
    getAccount
);

router.get(
    "/media",
    authorizePermissions(PERMISSIONS.content.read),
    getMedia
);

router.get(
    "/media/:mediaId",
    authorizePermissions(PERMISSIONS.content.read),
    getSingleMedia
);


// =====================================================
// PUBLISH
// =====================================================

router.post(
    "/post/image",
    authorizePermissions(PERMISSIONS.content.create),
    verifyPlatformAccess('instagram'),
    createImagePost
);

router.post(
    "/post/video",
    authorizePermissions(PERMISSIONS.content.create),
    verifyPlatformAccess('instagram'),
    createVideoPost
);

router.post(
    "/post/reel",
    authorizePermissions(PERMISSIONS.content.create),
    verifyPlatformAccess('instagram'),
    createReelPost
);

router.post(
    "/post/carousel",
    authorizePermissions(PERMISSIONS.content.create),
    verifyPlatformAccess('instagram'),
    createCarouselPost
);

router.post(
    "/post/story",
    authorizePermissions(PERMISSIONS.content.create),
    verifyPlatformAccess('instagram'),
    createStory
);


// =====================================================
// CONTAINER
// =====================================================

router.get(
    "/container/:containerId",
    authorizePermissions(PERMISSIONS.content.read),
    getContainerStatus
);


// =====================================================
// DELETE
// =====================================================

router.delete(
    "/post/:mediaId",
    authorizePermissions(PERMISSIONS.content.delete),
    deleteInstagramPost
);


// =====================================================
// COMMENTS
// =====================================================

router.get(
    "/post/:mediaId/comments",
    authorizePermissions(PERMISSIONS.content.read),
    getComments
);

router.post(
    "/post/:mediaId/comment",
    authorizePermissions(PERMISSIONS.content.create),
    createComment
);

router.post(
    "/comment/:commentId/reply",
    authorizePermissions(PERMISSIONS.content.create),
    replyToComment
);

router.delete(
    "/comment/:commentId",
    authorizePermissions(PERMISSIONS.content.delete),
    deleteComment
);


// =====================================================
// ANALYTICS
// =====================================================

router.get(
    "/analytics",
    authorizePermissions(PERMISSIONS.analytics.read),
    getAccountAnalytics
);

router.get(
    "/analytics/media/:mediaId",
    authorizePermissions(PERMISSIONS.analytics.read),
    getMediaAnalytics
);


// =====================================================
// TOKEN
// =====================================================

router.post(
    "/token/refresh",
    authorizePermissions(PERMISSIONS.socialAccounts.manage),
    refreshInstagramToken
);


// =====================================================
// DEBUG
// =====================================================

router.get(
    "/debug",
    authorizePermissions(PERMISSIONS.settings.read, PERMISSIONS.business.manage),
    debugInstagram
);


export default router;