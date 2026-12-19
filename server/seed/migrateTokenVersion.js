require("dotenv").config();

const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");

const migrate = async () => {
  try {
    await connectDB();

    const result = await User.updateMany(
      {
        tokenVersion: { $exists: false },
      },
      {
        $set: { tokenVersion: 0 },
      }
    );

    console.log(
      "Users updated:",
      result.modifiedCount
    );

  } catch (error) {
    console.error("Migration failed:", error.message);
    process.exitCode = 1;

  } finally {
    await mongoose.disconnect();
  }
};

migrate();