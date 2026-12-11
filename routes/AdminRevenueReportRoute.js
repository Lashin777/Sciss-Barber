import express from 'express';
import { adminProtect, adminOnly } from '../middlewares/authMiddleware.js';
import {
    getRevenueReportPdfController,
    getRevenueReportExcelController,
} from '../controllers/AdminRevenueReportController.js';

const router = express.Router();
router.get(
    '/api/admin/reports/revenue/pdf',
    adminProtect,
    adminOnly,
    getRevenueReportPdfController
);
router.get(
    '/api/admin/reports/revenue/excel',
    adminProtect,
    adminOnly,
    getRevenueReportExcelController
);

export default router;
