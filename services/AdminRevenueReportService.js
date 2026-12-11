import Payment from '../models/PaymentModel.js';
import Booking from '../models/bookingModel.js';
import User from '../models/userModel.js';
import WalkInCustomer from '../models/walkInCustomerModel.js';
import Service from '../models/Service.js';
import AppError from '../utils/AppError.js';

const INDIA_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const parseDate = (value, field) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new AppError(`${field} must use YYYY-MM-DD format`, 400);
    }
    const [year, month, day] = value.split('-').map(Number);
    const utc = new Date(Date.UTC(year, month - 1, day));
    if (
        utc.getUTCFullYear() !== year ||
        utc.getUTCMonth() !== month - 1 ||
        utc.getUTCDate() !== day
    ) {
        throw new AppError(`${field} must be a valid date`, 400);
    }
    return { value, start: new Date(utc.getTime() - INDIA_OFFSET_MS) };
};

const getAdminRevenueReportData = async ({ from, to } = {}) => {
    const fromDate = parseDate(from, 'from');
    const toDate = parseDate(to, 'to');
    if (fromDate.value > toDate.value) throw new AppError('from must be on or before to', 400);

    const start = fromDate.start;
    const end = new Date(toDate.start.getTime() + DAY_MS);
    const [summaryResult] = await Payment.aggregate([
        { $match: { status: 'SUCCESS', createdAt: { $gte: start, $lt: end } } },
        {
            $facet: {
                totals: [
                    {
                        $group: {
                            _id: null,
                            revenue: { $sum: '$amount' },
                            paymentCount: { $sum: 1 },
                        },
                    },
                ],
                methods: [
                    {
                        $group: {
                            _id: '$method',
                            revenue: { $sum: '$amount' },
                            paymentCount: { $sum: 1 },
                        },
                    },
                ],
            },
        },
    ]);

    const records = await Payment.aggregate([
        { $match: { status: 'SUCCESS', createdAt: { $gte: start, $lt: end } } },
        {
            $lookup: {
                from: Booking.collection.name,
                localField: 'bookingId',
                foreignField: '_id',
                as: 'booking',
            },
        },
        { $unwind: { path: '$booking', preserveNullAndEmptyArrays: true } },
        {
            $lookup: {
                from: User.collection.name,
                localField: 'userId',
                foreignField: '_id',
                as: 'user',
            },
        },
        { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
        {
            $lookup: {
                from: WalkInCustomer.collection.name,
                localField: 'booking.walkInCustomerId',
                foreignField: '_id',
                as: 'walkInCustomer',
            },
        },
        { $unwind: { path: '$walkInCustomer', preserveNullAndEmptyArrays: true } },
        {
            $addFields: {
                _serviceIds: {
                    $cond: [
                        { $gt: [{ $size: { $ifNull: ['$booking.serviceIds', []] } }, 0] },
                        '$booking.serviceIds',
                        {
                            $cond: [
                                { $ne: ['$booking.serviceId', null] },
                                ['$booking.serviceId'],
                                [],
                            ],
                        },
                    ],
                },
            },
        },
        {
            $lookup: {
                from: Service.collection.name,
                localField: '_serviceIds',
                foreignField: '_id',
                as: 'currentServices',
            },
        },
        { $sort: { createdAt: 1, _id: 1 } },
        {
            $project: {
                _id: 0,
                paymentId: { $toString: '$_id' },
                bookingId: { $toString: '$bookingId' },
                bookingToken: '$booking.bookingToken',
                customerName: { $ifNull: ['$user.name', '$walkInCustomer.name'] },
                customerEmail: '$user.email',
                customerPhone: { $ifNull: ['$user.phone', '$walkInCustomer.phone'] },
                method: 1,
                amount: 1,
                currency: 1,
                paymentDate: '$createdAt',
                services: {
                    $cond: [
                        { $gt: [{ $size: { $ifNull: ['$booking.serviceSnapshots', []] } }, 0] },
                        {
                            $map: {
                                input: '$booking.serviceSnapshots',
                                as: 'snapshot',
                                in: {
                                    name: '$$snapshot.name',
                                    price: '$$snapshot.price',
                                    duration: '$$snapshot.duration',
                                },
                            },
                        },
                        {
                            $map: {
                                input: '$currentServices',
                                as: 'service',
                                in: {
                                    name: '$$service.name',
                                    price: '$$service.price',
                                    duration: '$$service.duration',
                                },
                            },
                        },
                    ],
                },
            },
        },
    ]);

    const totals = summaryResult?.totals?.[0] || { revenue: 0, paymentCount: 0 };
    const byMethod = Object.fromEntries(
        (summaryResult?.methods || []).map(({ _id, revenue, paymentCount }) => [
            _id,
            { revenue, paymentCount },
        ])
    );
    return {
        range: { from: fromDate.value, to: toDate.value, timezone: 'Asia/Kolkata' },
        generatedAt: new Date(),
        summary: {
            revenue: Number(totals.revenue || 0),
            paymentCount: totals.paymentCount || 0,
            methods: {
                RAZORPAY: byMethod.RAZORPAY || { revenue: 0, paymentCount: 0 },
                WALLET: byMethod.WALLET || { revenue: 0, paymentCount: 0 },
            },
        },
        payments: records,
    };
};

export { getAdminRevenueReportData };
