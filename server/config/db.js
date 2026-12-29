const mongoose = require("mongoose");

// Do not forward driver messages containing connection details to callers.
const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log("MongoDB connected");
    } catch {
        throw new Error("Database connection failed");
    }
};

module.exports = connectDB;
