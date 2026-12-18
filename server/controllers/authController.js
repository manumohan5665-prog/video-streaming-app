const User = require("../models/User");
const generateToken = require("../utils/generateToken");

// Register a new user
const signup = async (req, res) => {
    try {
        const { name, email, password } = req.body || {};

        // Validate required fields
        if (
            typeof name !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string" ||
            !name.trim() ||
            !email.trim() ||
            !password.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Name, email and password are required",
            });
        }

        // Normalize email
        const normalizedEmail = email.trim().toLowerCase();

        // Validate password length
        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 8 characters",
            });
        }

        // Prevent Bcrypt password truncation
        if (Buffer.byteLength(password, "utf8") > 72) {
            return res.status(400).json({
                success: false,
                message: "Password cannot exceed 72 bytes",
            });
        }

        // Check if email already exists
        const existingUser = await User.findOne({
            email: normalizedEmail,
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Email already registered",
            });
        }

        // Create new user
        const user = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            password,
            role: "user",
        });

        // Return safe user information
        return res.status(201).json({
            success: true,
            message: "Account created successfully",
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                avatar: user.avatar,
                role: user.role,
                createdAt: user.createdAt,
            },
        });

    } catch (error) {
        // Handle duplicate email errors
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Email already registered",
            });
        }

        // Handle Mongoose validation errors
        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: Object.values(error.errors)
                    .map((err) => err.message)
                    .join(", "),
            });
        }

        console.error("Signup Error:", error.name);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};


// Login existing user
const login = async (req, res) => {
    try {
        const { email, password } = req.body || {};

        // Validate required fields
        if (
            typeof email !== "string" ||
            typeof password !== "string" ||
            !email.trim() ||
            !password.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required",
            });
        }

        // Prevent Bcrypt password truncation
        if (Buffer.byteLength(password, "utf8") > 72) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
            });
        }

        // Normalize email
        const normalizedEmail = email.trim().toLowerCase();

        // Find user and include password hash
        const user = await User.findOne({
            email: normalizedEmail,
        }).select("+password");

        // Check if user exists
        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
            });
        }

        // Verify password
        const isMatch = await user.comparePassword(password);

        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
            });
        }

        // Check account status
        if (!user.isActive) {
            return res.status(403).json({
                success: false,
                message: "Your account has been deactivated",
            });
        }

        // Generate JWT token
        const token = generateToken(user._id);

        // Return successful login response
        return res.status(200).json({
            success: true,
            message: "Login successful",
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                avatar: user.avatar,
                role: user.role,
            },
        });

    } catch (error) {
        console.error("Login Error:", error.name);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

// Test authenticated user
const getProtectedUser = (req, res) => {
  return res.status(200).json({
    success: true,
    message: "Protected route accessed successfully",
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      isActive: req.user.isActive,
    },
  });
};

module.exports = {
    signup,
    login,
    getProtectedUser,
};