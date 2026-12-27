const mongoose = require("mongoose");
const dotenv = require("dotenv");

const connectDB = require("../config/db");

const User = require("../models/User");
const Video = require("../models/Video");
const Like = require("../models/Like");
const Favorite = require("../models/Favorite");
const WatchLater = require("../models/WatchLater");
const WatchHistory = require("../models/WatchHistory");

dotenv.config();

const interactionModels = [
    Like,
    Favorite,
    WatchLater,
    WatchHistory,
];

// Find missing references
const findOrphans = async (Model, field, Target) => {
    return Model.aggregate([
        {
            $lookup: {
                from: Target.collection.name,
                localField: field,
                foreignField: "_id",
                as: "reference",
            },
        },
        {
            $match: {
                "reference.0": {
                    $exists: false,
                },
            },
        },
        {
            $project: {
                _id: 1,
                user: 1,
                video: 1,
            },
        },
    ]);
};

// Find duplicate user-video combinations
const findDuplicates = async (Model) => {
    return Model.aggregate([
        {
            $group: {
                _id: {
                    user: "$user",
                    video: "$video",
                },
                count: {
                    $sum: 1,
                },
            },
        },
        {
            $match: {
                count: {
                    $gt: 1,
                },
            },
        },
    ]);
};

// Compare public likes with actual Like documents
const findLikeMismatches = async () => {
    return Video.aggregate([
        {
            $lookup: {
                from: Like.collection.name,
                let: {
                    videoId: "$_id",
                },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $eq: ["$video", "$$videoId"],
                            },
                        },
                    },
                    {
                        $count: "total",
                    },
                ],
                as: "likeRecords",
            },
        },
        {
            $addFields: {
                actualLikes: {
                    $ifNull: [
                        {
                            $arrayElemAt: [
                                "$likeRecords.total",
                                0,
                            ],
                        },
                        0,
                    ],
                },
            },
        },
        {
            $match: {
                $expr: {
                    $ne: ["$likes", "$actualLikes"],
                },
            },
        },
        {
            $project: {
                _id: 1,
                title: 1,
                storedLikes: "$likes",
                actualLikes: 1,
            },
        },
    ]);
};

const auditInteractions = async () => {
    try {
        await connectDB();

        console.log("\nVIDTUBE INTERACTION AUDIT");
        console.log("=========================\n");

        let totalIssues = 0;

        for (const Model of interactionModels) {
            const [
                missingVideos,
                missingUsers,
                duplicates,
            ] = await Promise.all([
                findOrphans(Model, "video", Video),
                findOrphans(Model, "user", User),
                findDuplicates(Model),
            ]);

            console.log(`Collection: ${Model.collection.name}`);
            console.log(`Missing videos: ${missingVideos.length}`);
            console.log(`Missing users: ${missingUsers.length}`);
            console.log(`Duplicate groups: ${duplicates.length}`);

            if (missingVideos.length) {
                console.table(missingVideos);
            }

            if (missingUsers.length) {
                console.table(missingUsers);
            }

            if (duplicates.length) {
                console.table(duplicates);
            }

            totalIssues +=
                missingVideos.length +
                missingUsers.length +
                duplicates.length;

            console.log("-------------------------");
        }

        const likeMismatches = await findLikeMismatches();

        console.log(
            `Like counter mismatches: ${likeMismatches.length}`
        );

        if (likeMismatches.length) {
            console.table(likeMismatches);
        }

        totalIssues += likeMismatches.length;

        // Validate watch history values
        let invalidHistoryCount = 0;

        const cursor = WatchHistory.find()
            .select("watchCount lastWatchedAt")
            .lean()
            .cursor();

        for await (const history of cursor) {
            const validCount =
                Number.isSafeInteger(history.watchCount) &&
                history.watchCount >= 1;

            const validDate =
                history.lastWatchedAt instanceof Date &&
                Number.isFinite(
                    history.lastWatchedAt.getTime()
                );

            if (!validCount || !validDate) {
                invalidHistoryCount++;

                console.log(
                    "Invalid history record:",
                    history._id.toString()
                );
            }
        }

        console.log(
            `Invalid history records: ${invalidHistoryCount}`
        );

        totalIssues += invalidHistoryCount;

        console.log("\n=========================");
        console.log(`Total audit findings: ${totalIssues}`);

        if (totalIssues === 0) {
            console.log("INTERACTION AUDIT PASSED!");
        } else {
            console.log("INTERACTION AUDIT FAILED!");
            process.exitCode = 1;
        }

    } catch (error) {
        console.error(
            "Interaction audit failed:",
            error.message
        );

        process.exitCode = 1;

    } finally {
        await mongoose.disconnect();
    }
};

auditInteractions();