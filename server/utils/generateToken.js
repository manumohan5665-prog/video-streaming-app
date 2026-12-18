const jwt = require("jsonwebtoken");

// Generate JWT access token
const generateToken = (userId) => {
    return jwt.sign(
        { id: userId.toString() },
        process.env.JWT_SECRET,
        {
            algorithm: "HS256",
            expiresIn: process.env.JWT_EXPIRE || "1d",
        }
    );
};

module.exports = generateToken;