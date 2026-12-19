const { rateLimit } = require("express-rate-limit");

// Login rate limiter
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: true,

    message: {
        success: false,
        message: "Too many login attempts. Try again in 15 minutes",
    },
});

// Signup rate limiter
const signupLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-7",
    legacyHeaders: false,

    message: {
        success: false,
        message: "Too many signup attempts. Try again later",
    },
});

// Password change rate limiter
const passwordLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-7",
    legacyHeaders: false,

    message: {
        success: false,
        message: "Too many password change attempts. Try again later",
    },
});

module.exports = {
    loginLimiter,
    signupLimiter,
    passwordLimiter,
};