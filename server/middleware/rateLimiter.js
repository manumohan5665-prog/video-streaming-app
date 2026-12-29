const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const { changesEmail } = require("../utils/emailChange");

const emailChangeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: req => !changesEmail(req.user, req.body),
    keyGenerator: req => req.user._id.toString(),
    message: {
        success: false,
        message: "Too many email change attempts. Try again later.",
    },
});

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

// Video view rate limiter
const videoViewLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 30,

    standardHeaders: "draft-7",
    legacyHeaders: false,

    message: {
        success: false,
        message: "Too many video view requests. Please try again later",
    },
});

// Limit authenticated interaction mutations
const interactionLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,

    standardHeaders: "draft-7",
    legacyHeaders: false,

    keyGenerator: (req) => req.user._id.toString(),

    message: {
        success: false,
        message:
            "Too many interaction requests. Please try again later.",
    },
});

// Share authenticated read quotas across routes and group guests by IP.
const interactionReadLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,

    standardHeaders: "draft-7",
    legacyHeaders: false,

    keyGenerator: (req) => req.user
        ? req.user._id.toString()
        : `guest:${ipKeyGenerator(req.ip)}`,

    message: {
        success: false,
        message:
            "Too many requests. Please try again later.",
    },
});

module.exports = {
  emailChangeLimiter,
  loginLimiter,
  signupLimiter,
  passwordLimiter,
  videoViewLimiter,
  interactionLimiter,
  interactionReadLimiter,
};
