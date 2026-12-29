const express = require("express");

const {
    signup,
    login,
    getMe,
    updateProfile,
    changePassword,
} = require("../controllers/authController");

const protect = require("../middleware/authMiddleware");

const {
    loginLimiter,
    signupLimiter,
    passwordLimiter,
    emailChangeLimiter,
} = require("../middleware/rateLimiter");

const router = express.Router();

router.use((req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
});
router.use(express.json());
router.use((error, req, res, next) => {
    if (![400, 413, 415].includes(error.status)) return next(error);
    return res.status(error.status).json({ success: false, message: "Invalid request body" });
});

// Public authentication routes
router.post("/signup", signupLimiter, signup);

router.post("/login", loginLimiter, login);

// Protected profile routes
router.get("/me", protect, getMe);

router.put("/profile", protect, emailChangeLimiter, updateProfile);

router.put(
    "/change-password",
    protect,
    passwordLimiter,
    changePassword
);

module.exports = router;
