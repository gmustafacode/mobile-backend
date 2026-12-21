import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { verifyPlatformAccess } from "../middleware/platformAccess.js";
import { PERMISSIONS } from "../lib/rbac.js";


// OAuth / Account
import {

    connectX,
    xCallback,
    getXAccount

} from "../controllers/x.controller.js";


// Posts
import {
    createTextPost
} from "../controllers/x/textPost.controller.js";


import {
    createImagePost
} from "../controllers/x/imagePost.controller.js";


import {
    deletePost
} from "../controllers/x/deletePost.controller.js";


// Analytics
import {
    getAnalytics
} from "../controllers/x/analytics.controller.js";


// Debug
import {
    debugX
} from "../controllers/x/debug.controller.js";


const router =
    express.Router();


// =====================================================
// OAUTH
// =====================================================

router.get(
    "/connect",
    connectX
);


router.get(
    "/callback",
    xCallback
);

router.use(authMiddleware);


// =====================================================
// ACCOUNT
// =====================================================

router.get(
    "/me",
    authorizePermissions(PERMISSIONS.socialAccounts.read),
    getXAccount
);


// =====================================================
// TEXT POST
// =====================================================

router.post(
    "/post/text",
    authorizePermissions(PERMISSIONS.content.create),
    verifyPlatformAccess('x'),
    createTextPost
);


// =====================================================
// IMAGE POST
// =====================================================

router.post(
    "/post/image",
    authorizePermissions(PERMISSIONS.content.create),
    // multer middleware yahan add karenge
    // upload.single("image"),
    verifyPlatformAccess('x'),
    createImagePost
);


// =====================================================
// DELETE POST
// =====================================================

router.delete(
    "/post/:postId",
    authorizePermissions(PERMISSIONS.content.delete),
    deletePost
);


// =====================================================
// ANALYTICS
// =====================================================

router.get(
    "/analytics",
    authorizePermissions(PERMISSIONS.analytics.read),
    getAnalytics
);


// =====================================================
// DEBUG
// =====================================================

router.get(
    "/debug",
    authorizePermissions(PERMISSIONS.settings.read, PERMISSIONS.business.manage),
    debugX
);


export default router;