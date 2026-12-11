import bcrypt from 'bcrypt';
import User from '../models/userModel.js';
import Booking from '../models/bookingModel.js';
import Payment from '../models/PaymentModel.js';
import jwt from 'jsonwebtoken';
import { hashPassword, comparePassword } from '../utils/passwordUtils.js';
import {
    generateOtp,
    consumeOtp,
    generateAdminEmailChangeOtp,
    getAdminEmailChangeOtp,
} from './otpService.js';
import Otp from '../models/otpmodel.js';
import mongoose from 'mongoose';
import AppError from '../utils/AppError.js';

const adminLogin = async (email, password) => {
    const normalizedEmail = String(email || '')
        .trim()
        .toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user || user.role !== 'ADMIN') {
        throw new Error('Invalid admin credentials');
    }

    if (user.status === 'BLOCKED') {
        throw new Error('Your admin account is blocked');
    }

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
        throw new Error('Invalid admin credentials');
    }

    const token = jwt.sign(
        { id: user._id, role: user.role, tokenVersion: user.tokenVersion },
        process.env.JWT_SECRET,
        { expiresIn: '1d' }
    );
    return {
        token,
        user: {
            id: user._id,
            name: user.name,
            email: user.email,
        },
    };
};

// Worked by Codex: keep admin password recovery separate from customer recovery.
const requestAdminPasswordReset = async (email, otpSender = generateOtp) => {
    const normalizedEmail = String(email || '')
        .trim()
        .toLowerCase();
    const admin = await User.findOne({
        email: normalizedEmail,
        role: 'ADMIN',
        status: 'ACTIVE',
    }).select('_id');
    if (admin) await otpSender(normalizedEmail, 'ADMIN_PASSWORD_RESET');
};

const resetAdminPassword = async (email, otp, newPassword, otpConsumer = consumeOtp) => {
    const normalizedEmail = String(email || '')
        .trim()
        .toLowerCase();
    const admin = await User.findOne({ email: normalizedEmail, role: 'ADMIN', status: 'ACTIVE' });
    if (!admin) throw new AppError('Invalid or expired verification code', 400);

    try {
        await otpConsumer(normalizedEmail, otp, 'ADMIN_PASSWORD_RESET');
    } catch (error) {
        if (/invalid OTP|expired|already used/i.test(error.message || '')) {
            throw new AppError('Invalid or expired verification code', 400);
        }
        throw error;
    }
    const password = await hashPassword(newPassword);
    const result = await User.updateOne(
        { _id: admin._id, role: 'ADMIN', status: 'ACTIVE' },
        { $set: { password }, $inc: { tokenVersion: 1 } }
    );
    if (!result.matchedCount) throw new AppError('Admin account is no longer active', 400);
};

const changeAdminPassword = async (userId, currentPassword, newPassword) => {
    if (typeof newPassword !== 'string' || newPassword.length < 8)
        throw Object.assign(new Error('New password must be at least 8 characters.'), {
            statusCode: 400,
            field: 'newPassword',
        });
    const admin = await User.findOne({ _id: userId, role: 'ADMIN', status: { $ne: 'BLOCKED' } });
    if (!admin || !admin.password)
        throw Object.assign(new Error('Admin account is unavailable for password changes.'), {
            statusCode: 404,
            field: 'currentPassword',
        });
    if (!(await comparePassword(currentPassword, admin.password)))
        throw Object.assign(new Error('Current password is incorrect.'), {
            statusCode: 400,
            field: 'currentPassword',
        });
    if (await comparePassword(newPassword, admin.password))
        throw Object.assign(
            new Error('Choose a new password different from your current password.'),
            { statusCode: 400, field: 'newPassword' }
        );
    const password = await hashPassword(newPassword);
    const result = await User.updateOne(
        { _id: admin._id, role: 'ADMIN', status: { $ne: 'BLOCKED' }, password: admin.password },
        { $set: { password }, $inc: { tokenVersion: 1 } }
    );
    if (!result.matchedCount)
        throw Object.assign(
            new Error('Password changed in another request. Sign in again and retry.'),
            { statusCode: 409, field: 'currentPassword' }
        );
};

const requestAdminEmailChange = async (userId, newEmail) => {
    const email = String(newEmail || '')
        .trim()
        .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        throw Object.assign(new Error('Enter a valid email address.'), {
            statusCode: 400,
            field: 'email',
        });
    const admin = await User.findOne({
        _id: userId,
        role: 'ADMIN',
        status: { $ne: 'BLOCKED' },
    }).select('email');
    if (!admin)
        throw Object.assign(new Error('Admin account is unavailable.'), {
            statusCode: 404,
            field: 'email',
        });
    if (admin.email.toLowerCase() === email)
        throw Object.assign(new Error('This is already your current email.'), {
            statusCode: 400,
            field: 'email',
        });
    if (await User.exists({ email }))
        throw Object.assign(new Error('This email address is already registered.'), {
            statusCode: 409,
            field: 'email',
        });
    return generateAdminEmailChangeOtp(userId, email);
};

const verifyAdminEmailChange = async (userId, newEmail, otp) => {
    const email = String(newEmail || '')
        .trim()
        .toLowerCase();
    if (!/^\d{6}$/.test(String(otp || '')))
        throw Object.assign(new Error('Enter the six-digit verification code.'), {
            statusCode: 400,
            field: 'otp',
        });
    const challengeId = await getAdminEmailChangeOtp(userId, email, otp);
    const session = await mongoose.startSession();
    let updatedAdmin;
    try {
        await session.withTransaction(async () => {
            const consumed = await Otp.findOneAndUpdate(
                {
                    _id: challengeId,
                    ownerId: userId,
                    email,
                    otp: String(otp),
                    purpose: 'ADMIN_EMAIL_CHANGE',
                    isUsed: false,
                    expiresAt: { $gt: new Date() },
                    attempts: { $lt: 5 },
                    $or: [{ lockedUntil: null }, { lockedUntil: { $lte: new Date() } }],
                },
                { $set: { isUsed: true } },
                { returnDocument: 'after', session }
            );
            if (!consumed)
                throw Object.assign(new Error('Invalid or expired verification code.'), {
                    statusCode: 400,
                    field: 'otp',
                });
            updatedAdmin = await User.findOneAndUpdate(
                { _id: userId, role: 'ADMIN', status: { $ne: 'BLOCKED' } },
                { $set: { email, isEmailVerified: true } },
                { returnDocument: 'after', runValidators: true, select: '-password', session }
            );
            if (!updatedAdmin)
                throw Object.assign(new Error('Admin account is unavailable.'), {
                    statusCode: 404,
                    field: 'email',
                });
        });
    } catch (error) {
        if (error.code === 11000)
            throw Object.assign(new Error('This email address is already registered.'), {
                statusCode: 409,
                field: 'email',
            });
        throw error;
    } finally {
        await session.endSession();
    }
    return updatedAdmin.email;
};
const blockUser = async (userId) => {
    const blockedUser = await User.findOneAndUpdate(
        { _id: userId, role: 'CUSTOMER' },
        { status: 'BLOCKED' }
    );
    return blockedUser;
};

const UnblockUser = async (userId) => {
    const unblockedUser = await User.findOneAndUpdate(
        { _id: userId, role: 'CUSTOMER' },
        { status: 'ACTIVE' }
    );
    return unblockedUser;
};

const getAllUser = async (search, page, list, date) => {
    let filter = { role: 'CUSTOMER' };

    if (search) {
        const escapedSearch = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.name = { $regex: escapedSearch, $options: 'i' };
    }
    if (date) {
        const startDate = new Date(`${date}T00:00:00.000Z`);
        const endDate = new Date(startDate);
        endDate.setUTCDate(endDate.getUTCDate() + 1);
        filter.createdAt = {
            $gte: startDate,
            $lt: endDate,
        };
    }
    const currentPage = page || 1;
    const perPage = list || 10;

    const users = await User.find(filter)
        .select('-password')
        .sort({ createdAt: -1 })
        .skip((currentPage - 1) * perPage)
        .limit(perPage);
    return users;
};

const getCustomerById = async (userId) => {
    const result = await User.findOne({ _id: userId, role: 'CUSTOMER' }).select('-password');

    if (!result) {
        throw new Error('Customer Id not found');
    }

    return result;
};

const getCustomerBookingHistory = async (userId, requestedPage = 1, limit = 5) => {
    const pageSize = Number(limit);
    const parsedPage = Number(requestedPage);
    const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const total = await Booking.countDocuments({ userId });
    const totalPages = Math.ceil(total / pageSize);
    const currentPage = totalPages ? Math.min(page, totalPages) : 1;
    const bookings = await Booking.find({ userId })
        .select(
            '_id bookingToken serviceId serviceIds serviceSnapshots appointmentDate appointmentStart appointmentEnd servicePrice status'
        )
        .populate({ path: 'serviceIds', select: 'name' })
        .populate({ path: 'serviceId', select: 'name' })
        .sort({ appointmentDate: -1, appointmentStart: -1, _id: -1 })
        .skip((currentPage - 1) * pageSize)
        .limit(pageSize)
        .lean();

    if (!bookings.length)
        return {
            bookings: [],
            pagination: { page: currentPage, limit: pageSize, total, totalPages },
        };

    const payments = await Payment.find({
        userId,
        bookingId: { $in: bookings.map((booking) => booking._id) },
    })
        .select('bookingId method status amount currency')
        .lean();
    const paymentByBooking = new Map(
        payments.map((payment) => [String(payment.bookingId), payment])
    );

    return {
        bookings: bookings.map((booking) => ({
            ...booking,
            payment: paymentByBooking.get(String(booking._id)) || null,
        })),
        pagination: { page: currentPage, limit: pageSize, total, totalPages },
    };
};

export {
    adminLogin,
    requestAdminPasswordReset,
    resetAdminPassword,
    changeAdminPassword,
    requestAdminEmailChange,
    verifyAdminEmailChange,
    blockUser,
    UnblockUser,
    getAllUser,
    getCustomerById,
    getCustomerBookingHistory,
};
