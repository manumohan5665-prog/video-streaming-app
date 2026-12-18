const express = require("express");

const {
    signup,
    login,
    getProtectedUser,
} = require("../controllers/authController");

const protect = require("../middleware/authMiddleware");

const router = express.Router();

// Public authentication routes
router.post("/signup", signup);
router.post("/login", login);

// Protected test route
router.get("/protected", protect, getProtectedUser);

module.exports = router;