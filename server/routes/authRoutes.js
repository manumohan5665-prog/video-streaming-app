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
} = require("../middleware/rateLimiter");

const router = express.Router();

// Public authentication routes
router.post("/signup", signupLimiter, signup);

router.post("/login", loginLimiter, login);

// Protected profile routes
router.get("/me", protect, getMe);

router.put("/profile", protect, updateProfile);

router.put(
    "/change-password",
    protect,
    passwordLimiter,
    changePassword
);

module.exports = router;