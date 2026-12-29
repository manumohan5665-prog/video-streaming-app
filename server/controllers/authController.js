const User = require("../models/User");
const generateToken = require("../utils/generateToken");
const { normalizeEmail, changesEmail } = require("../utils/emailChange");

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
        const token = generateToken(
            user._id,
            user.tokenVersion
        );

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


// Get authenticated user profile
const getMe = (req, res) => {
    return res.status(200).json({
        success: true,
        user: {
            id: req.user._id,
            name: req.user.name,
            email: req.user.email,
            avatar: req.user.avatar,
            role: req.user.role,
            isActive: req.user.isActive,
            createdAt: req.user.createdAt,
            updatedAt: req.user.updatedAt,
        },
    });
};


const accountConflict = res => res.status(409).json({
    success: false,
    message: "Account changed during update. Sign in again and retry.",
});

// Update authenticated user profile
const updateProfile = async (req, res) => {
    try {
        const body = req.body || {};
        const { name, avatar, email, currentPassword } = body;

        // Check whether fields were provided
        if (!["name", "avatar", "email"].some(key => Object.hasOwn(body, key)) ||
            Object.keys(body).some(key => !["name", "avatar", "email", "currentPassword"].includes(key)) ||
            (currentPassword !== undefined && email === undefined)) {
            return res.status(400).json({
                success: false,
                message: "Only name, email and avatar may be updated. Confirm email changes with currentPassword.",
            });
        }

        const account = req.user;
        const changing = changesEmail(account, body);
        const updates = {};
        const filter = {
            _id: account._id,
            isActive: true,
            tokenVersion: account.tokenVersion,
            email: account.email,
        };

        if (email !== undefined) {
            if (typeof email !== "string" || !email.trim()) {
                return res.status(400).json({ success: false, message: "Invalid email" });
            }
            if (changing) {
                updates.email = normalizeEmail(email);
                await User.validate({ email: updates.email }, ["email"]);
            }
        }

        // Validate and update name
        if (name !== undefined) {
            if (
                typeof name !== "string" ||
                name.trim().length < 2 ||
                name.trim().length > 50
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Name must contain 2 to 50 characters",
                });
            }

            filter.name = account.name;
            updates.name = name.trim();
        }

        // Validate and update avatar
        if (avatar !== undefined) {
            if (
                typeof avatar !== "string" ||
                avatar.length > 2048
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid avatar URL",
                });
            }

            const avatarUrl = avatar.trim();

            if (avatarUrl !== "") {
                try {
                    const url = new URL(avatarUrl);

                    if (url.protocol !== "https:") {
                        throw new Error("Invalid protocol");
                    }
                } catch {
                    return res.status(400).json({
                        success: false,
                        message: "Avatar must be a valid HTTPS URL",
                    });
                }
            }

            filter.avatar = account.avatar;
            updates.avatar = avatarUrl;
        }

        const update = { $set: updates };
        if (changing) {
            if (typeof currentPassword !== "string" || !currentPassword.trim() ||
                Buffer.byteLength(currentPassword, "utf8") > 72) {
                return res.status(400).json({ success: false, message: "Valid current password required" });
            }
            const credentials = await User.findOne(filter).select("+password");
            if (!credentials) return accountConflict(res);
            if (!await credentials.comparePassword(currentPassword)) {
                return res.status(400).json({ success: false, message: "Current password is incorrect" });
            }
            update.$inc = { tokenVersion: 1 };
        }

        // Check the authenticated snapshot again after bcrypt. A losing write
        // cannot change any profile fields or increment the session version.
        const user = Object.keys(updates).length
            ? await User.findOneAndUpdate(filter, update, { runValidators: true, returnDocument: "after" })
            : account;
        if (!user) return accountConflict(res);

        return res.status(200).json({
            success: true,
            message: changing ? "Email updated. Sign in again." : "Profile updated successfully",
            ...(changing && { requiresLogin: true }),
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                avatar: user.avatar,
                role: user.role,
                updatedAt: user.updatedAt,
            },
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ success: false, message: "Email already registered" });
        }
        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                message: Object.values(error.errors)
                    .map((err) => err.message)
                    .join(", "),
            });
        }

        console.error("Update Profile Error:", error.name);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};


// Change authenticated user password
const changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } =
            req.body || {};

        // Validate required fields
        if (
            typeof currentPassword !== "string" ||
            typeof newPassword !== "string" ||
            !currentPassword.trim() ||
            !newPassword.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Current and new passwords are required",
            });
        }

        // Validate new password
        if (newPassword.length < 8) {
            return res.status(400).json({
                success: false,
                message: "New password must be at least 8 characters",
            });
        }

        // Prevent Bcrypt truncation
        if (
            Buffer.byteLength(currentPassword, "utf8") > 72 ||
            Buffer.byteLength(newPassword, "utf8") > 72
        ) {
            return res.status(400).json({
                success: false,
                message: "Password cannot exceed 72 bytes",
            });
        }

        // Retrieve user with password hash
        const user = await User.findById(
            req.user._id
        ).select("+password");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        if (!user.isActive) {
            return res.status(403).json({
                success: false,
                message: "Your account has been deactivated",
            });
        }

        if (user.tokenVersion !== req.user.tokenVersion) return accountConflict(res);

        // Verify current password
        const isMatch = await user.comparePassword(
            currentPassword
        );

        if (!isMatch) {
            return res.status(400).json({
                success: false,
                message: "Current password is incorrect",
            });
        }

        // Prevent reuse of current password
        const isSamePassword = await user.comparePassword(
            newPassword
        );

        if (isSamePassword) {
            return res.status(400).json({
                success: false,
                message: "New password must be different",
            });
        }

        // Assign new password
        user.password = newPassword;

        // Invalidate previously issued tokens
        user.$inc("tokenVersion", 1);

        // Preserve the bcrypt save hook and condition the write on the session
        // still being current after password verification and hashing.
        user.$where = { tokenVersion: req.user.tokenVersion, isActive: true };
        await user.save();

        return res.status(200).json({
            success: true,
            message: "Password changed successfully",
        });

    } catch (error) {
        if (error.name === "DocumentNotFoundError") return accountConflict(res);
        console.error("Change Password Error:", error.name);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
};

module.exports = {
    signup,
    login,
    getMe,
    updateProfile,
    changePassword,
};
