import express from "express";
import authMiddleware from "../middleware/auth.js";
import { authorizePermissions } from "../middleware/rbac.js";
import { verifyPlatformAccess } from "../middleware/platformAccess.js";
import { PERMISSIONS } from "../lib/rbac.js";


// =====================================================
// MAIN LINKEDIN CONTROLLER
// =====================================================

import {

    connectLinkedIn,

    linkedInCallback,

    getLinkedInProfile

} from "../controllers/linkedin.controller.js";


// =====================================================
// POST CONTROLLERS
// =====================================================

import {

    createLinkedInTextPost

} from "../controllers/linkedin/textPost.controller.js";


import {

    createLinkedInImagePost

} from "../controllers/linkedin/imagePost.controller.js";


import {

    createLinkedInVideoPost

} from "../controllers/linkedin/videoPost.controller.js";


import {
    createLinkedInDocumentPost
} from "../controllers/linkedin/documentPost.controller.js";

import {
    createLinkedInArticlePost
} from "../controllers/linkedin/articlePost.controller.js";

import {
    deleteLinkedInPost
} from "../controllers/linkedin/deletePost.controller.js";



import {

    getLinkedInFullAnalytics,

    debugLinkedInAPIs

} from "../controllers/linkedin/linkedinAnalytics.controller.js";


// =====================================================
// MULTER
// =====================================================

import multer from "multer";


const upload =
    multer({

        storage:
            multer.memoryStorage()

    });


// =====================================================
// ROUTER
// =====================================================

const router =
    express.Router();


// =====================================================
// LINKEDIN OAUTH
// =====================================================


// Connect LinkedIn

router.get(

    "/connect",

    connectLinkedIn

);


// LinkedIn Callback

router.get(

    "/callback",

    linkedInCallback

);

router.use(authMiddleware);


// =====================================================
// TEXT POST
// =====================================================

// POST
// /api/social/linkedin/post/text

router.post(
    "/post/text",
    authorizePermissions(PERMISSIONS.content.create),
    verifyPlatformAccess('linkedin'),
    createLinkedInTextPost
);

// =====================================================
// ARTICLE / LINK POST
// =====================================================

// POST
// /api/social/linkedin/post/article

router.post(
    "/post/article",
    authorizePermissions(PERMISSIONS.content.create),
    verifyPlatformAccess('linkedin'),
    createLinkedInArticlePost
);


// =====================================================
// IMAGE POST
// =====================================================

// POST
// /api/social/linkedin/post/image

router.post(
    "/post/image",
    authorizePermissions(PERMISSIONS.content.create),
    verifyPlatformAccess('linkedin'),
    (req, res, next) => {
        upload.any()(req, res, (err) => {
            if (err) return next(err);
            if (!req.file && req.files && req.files.length > 0) {
                req.file = req.files.find((f) => f.fieldname === "image" || f.fieldname === "file") || req.files[0];
            }
            next();
        });
    },
    createLinkedInImagePost
);


// =====================================================
// VIDEO POST
// =====================================================

// POST
// /api/social/linkedin/post/video

router.post(
    "/post/video",
    authorizePermissions(PERMISSIONS.content.create),
    verifyPlatformAccess('linkedin'),
    (req, res, next) => {
        upload.any()(req, res, (err) => {
            if (err) return next(err);
            if (!req.file && req.files && req.files.length > 0) {
                req.file = req.files.find((f) => f.fieldname === "video" || f.fieldname === "file") || req.files[0];
            }
            next();
        });
    },
    createLinkedInVideoPost
);


// =====================================================
// DOCUMENT POST
// =====================================================

// POST
// /api/social/linkedin/post/document

router.post(
    "/post/document",
    authorizePermissions(PERMISSIONS.content.create),
    verifyPlatformAccess('linkedin'),
    (req, res, next) => {
        upload.any()(req, res, (err) => {
            if (err) return next(err);
            if (!req.file && req.files && req.files.length > 0) {
                req.file = req.files.find((f) => f.fieldname === "document" || f.fieldname === "file") || req.files[0];
            }
            next();
        });
    },
    createLinkedInDocumentPost
);

router.get("/me", authorizePermissions(PERMISSIONS.socialAccounts.read), getLinkedInProfile);


// =====================================================
// DELETE POST
// =====================================================

// DELETE
// /api/social/linkedin/post/:postId

router.delete(

    "/post/:postId",

    authorizePermissions(PERMISSIONS.content.delete),

    deleteLinkedInPost

);


// =====================================================
// GET ANALYTICS
// =====================================================

// GET
// /api/social/linkedin/analytics

router.get(

    "/analytics",

    authorizePermissions(PERMISSIONS.analytics.read),

    getLinkedInFullAnalytics

);


// =====================================================
// DEBUG — raw LinkedIn API responses
// GET /api/social/linkedin/debug?postUrn=urn:li:share:xxx
// =====================================================

router.get(

    "/debug",

    authorizePermissions(PERMISSIONS.settings.read, PERMISSIONS.business.manage),

    debugLinkedInAPIs

);

// =====================================================
// EXPORT
// =====================================================

export default router;