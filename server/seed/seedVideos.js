const dotenv = require("dotenv");
const mongoose = require("mongoose");

const connectDB = require("../config/db");
const User = require("../models/User");
const Video = require("../models/Video");

const videoData = require("./videos.json");

dotenv.config();

// Extract YouTube video ID
const getYouTubeId = (videoUrl) => {
    return new URL(videoUrl).pathname.split("/")[2];
};

const seedVideos = async () => {
    try {
        // Connect to MongoDB
        await connectDB();

        // Ensure indexes are initialized
        await Video.init();

        // Validate dataset
        if (!Array.isArray(videoData) || !videoData.length) {
            throw new Error("Video dataset is empty or invalid");
        }

        // Find administrator
        const adminEmail = process.env.SEED_ADMIN_EMAIL;

        if (!adminEmail) {
            throw new Error("SEED_ADMIN_EMAIL is required");
        }

        const admin = await User.findOne({
            email: adminEmail.trim().toLowerCase(),
            role: "admin",
            isActive: true,
        });

        if (!admin) {
            throw new Error("Active administrator not found");
        }

        console.log("Administrator verified");

        // Prepare and validate all video documents
        const preparedVideos = [];
        const seenIds = new Set();
        const seenYouTubeIds = new Set();

        for (const item of videoData) {
            if (!Number.isSafeInteger(item.id) || item.id < 1) {
                throw new Error("Invalid legacy video ID");
            }

            if (seenIds.has(item.id)) {
                throw new Error(
                    `Duplicate legacy ID: ${item.id}`
                );
            }

            const video = new Video({
                legacyId: item.id,
                title: item.title,
                description: item.description,
                category: item.category,
                creator: item.creator,
                duration: item.duration,
                thumbnail: item.thumbnail,
                videoUrl: item.videoUrl,

                views: 0,
                likes: 0,
                uploaded: null,

                featured: item.featured === true,
                trending: item.trending === true,

                // Publish only after playback review
                isPublished: false,

                addedBy: admin._id,
            });

            // Run existing schema validation
            await video.validate();

            const youtubeId = getYouTubeId(video.videoUrl);

            if (seenYouTubeIds.has(youtubeId)) {
                throw new Error(
                    `Duplicate YouTube video: ${youtubeId}`
                );
            }

            seenIds.add(item.id);
            seenYouTubeIds.add(youtubeId);

            preparedVideos.push(video);
        }

        console.log(
            `${preparedVideos.length} videos validated successfully`
        );

        // Retrieve existing video records
        const existingVideos = await Video.find({})
            .select("legacyId videoUrl")
            .lean();

        const existingLegacyIds = new Set(
            existingVideos
                .map((video) => video.legacyId)
                .filter((id) => id !== undefined && id !== null)
        );

        const existingYouTubeIds = new Set(
            existingVideos.map((video) =>
                getYouTubeId(video.videoUrl)
            )
        );

        // Insert only new videos
        let inserted = 0;
        let skipped = 0;

        for (const video of preparedVideos) {
            const youtubeId = getYouTubeId(video.videoUrl);

            if (
                existingLegacyIds.has(video.legacyId) ||
                existingYouTubeIds.has(youtubeId)
            ) {
                console.log(`Skipped: ${video.title}`);
                skipped++;
                continue;
            }

            await video.save();

            existingLegacyIds.add(video.legacyId);
            existingYouTubeIds.add(youtubeId);

            console.log(`Inserted: ${video.title}`);
            inserted++;
        }

        // Display final results
        const total = await Video.countDocuments();

        const published = await Video.countDocuments({
            isPublished: true,
        });

        console.log("\n--- VidTube Seed Summary ---");
        console.log(`Dataset videos: ${videoData.length}`);
        console.log(`Inserted: ${inserted}`);
        console.log(`Skipped: ${skipped}`);
        console.log(`Total database videos: ${total}`);
        console.log(`Published videos: ${published}`);
        console.log("Video seeding completed successfully!");

    } catch (error) {
        console.error("Video Seeding Error:", error.message);
        process.exitCode = 1;

    } finally {
        await mongoose.disconnect();
    }
};

seedVideos();