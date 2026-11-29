import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String },
    emailVerified: { type: Date, default: null },
    image: { type: String, default: null },
    providers: [{
        provider: { type: String, enum: ['email', 'google', 'github'], required: true },
        providerId: { type: String, required: true },
        linkedAt: { type: Date, default: Date.now }
    }],
    googleId: { type: String, default: null },
    githubId: { type: String, default: null }
}, { timestamps: true });

userSchema.index({ 'providers.provider': 1, 'providers.providerId': 1 }, { unique: true, sparse: true });

export default mongoose.model("User", userSchema);
