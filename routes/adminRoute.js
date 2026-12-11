import {
    adminLoginController,
    requestAdminPasswordResetController,
    resetAdminPasswordController,
    adminBlockController,
    adminUnblockController,
    getAllUserController,
    adminLogoutController,
    renderAdminLoginPageController,
    renderAdminUsersPageController,
    getCustomerByIdController,
    renderCustomerDetailsPageController,
    renderAdminDashboardController,
    renderAdminCalendarController,
    renderAdminRevenuePageController,
    renderAdminPaymentsPageController,
    renderAdminReferralsPageController,
    renderAdminProfileController,
    changeAdminPasswordController,
    requestAdminEmailChangeController,
    verifyAdminEmailChangeController,
    getAdminRevenueReportController,
    getAdminPaymentsController,
    getAdminReferralsController,
    getAdminCalendarController,
} from '../controllers/adminController.js';
import express from 'express';
import {
    adminProtect,
    adminPageProtect,
    adminOnly,
    preventCache,
} from '../middlewares/authMiddleware.js';
import {
    validationLogin,
    validationResetPassword,
    validationForgotPassword,
    validationAdminUserQuery,
    validationMongoId,
    validationProfileUpdate,
    validationAdminPasswordChange,
    validationAdminEmailChangeRequest,
    validationAdminEmailChangeVerify,
} from '../middlewares/validation.js';
import upload from '../middlewares/uploadMiddleware.js';
import { updateUserProfileController } from '../controllers/UserController.js';

const router = express.Router();
const ignoreAdminProfilePhone = (req, res, next) => {
    if (req.body) delete req.body.phone;
    next();
};

router.post('/api/admin/login', validationLogin, adminLoginController);
router.post(
    '/api/admin/forget-password',
    validationForgotPassword,
    requestAdminPasswordResetController
);
router.patch('/api/admin/reset-password', validationResetPassword, resetAdminPasswordController);
router.post('/api/admin/logout', adminProtect, adminLogoutController);
router.patch(
    '/api/admin/profile',
    adminProtect,
    adminOnly,
    upload.single('profileImage'),
    ignoreAdminProfilePhone,
    validationProfileUpdate,
    updateUserProfileController
);
router.patch(
    '/api/admin/profile/password',
    adminProtect,
    adminOnly,
    validationAdminPasswordChange,
    changeAdminPasswordController
);
router.post(
    '/api/admin/profile/email/request',
    adminProtect,
    adminOnly,
    validationAdminEmailChangeRequest,
    requestAdminEmailChangeController
);
router.post(
    '/api/admin/profile/email/verify',
    adminProtect,
    adminOnly,
    validationAdminEmailChangeVerify,
    verifyAdminEmailChangeController
);
router.patch(
    '/api/admin/users/:id/block',
    adminProtect,
    adminOnly,
    validationMongoId,
    adminBlockController
);
router.patch(
    '/api/admin/users/:id/unblock',
    adminProtect,
    adminOnly,
    validationMongoId,
    adminUnblockController
);
router.get(
    '/api/admin/getUser',
    adminProtect,
    adminOnly,
    validationAdminUserQuery,
    getAllUserController
);
router.get(
    '/api/admin/users/:id',
    adminProtect,
    adminOnly,
    validationMongoId,
    getCustomerByIdController
);
router.get('/admin/login', renderAdminLoginPageController);
router.get('/admin/users', adminPageProtect, preventCache, renderAdminUsersPageController);
router.get('/admin/users/:id', adminPageProtect, preventCache, renderCustomerDetailsPageController);
// Worked by Codex: protected HTML pages redirect expired admin sessions to the login screen.
router.get('/admin/dashboard', adminPageProtect, preventCache, renderAdminDashboardController);
router.get('/admin/calendar', adminPageProtect, preventCache, renderAdminCalendarController);
router.get('/admin/revenue', adminPageProtect, preventCache, renderAdminRevenuePageController);
router.get('/admin/payments', adminPageProtect, preventCache, renderAdminPaymentsPageController);
router.get('/admin/referrals', adminPageProtect, preventCache, renderAdminReferralsPageController);
router.get(
    '/admin/profile',
    adminPageProtect,
    adminOnly,
    preventCache,
    renderAdminProfileController
);
router.get('/api/admin/calendar', adminProtect, adminOnly, getAdminCalendarController);
router.get('/api/admin/revenue', adminProtect, adminOnly, getAdminRevenueReportController);
router.get(
    '/api/admin/payments',
    adminProtect,
    adminOnly,
    preventCache,
    getAdminPaymentsController
);
router.get(
    '/api/admin/referrals',
    adminProtect,
    adminOnly,
    preventCache,
    getAdminReferralsController
);
export default router;
