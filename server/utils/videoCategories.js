const VIDEO_CATEGORIES = [
    "Education",
    "Music",
    "Comedy",
    "Sports",
    "Travel",
];

const normalizeCategory = (value) => {
    return VIDEO_CATEGORIES.find(
        (category) =>
            category.toLowerCase() ===
            value.trim().toLowerCase()
    );
};

module.exports = {
    VIDEO_CATEGORIES,
    normalizeCategory,
};