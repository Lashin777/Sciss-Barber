import mongoose from 'mongoose';

const walletSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            unique: true,
        },
        balance: {
            type: Number,
            default: 0,
            min: 0,
        },
        currency: {
            type: String,
            default: 'INR',
        },
    },
    { timestamps: true }
);

const Wallte = mongoose.model('wallet', walletSchema);

export default Wallte;
