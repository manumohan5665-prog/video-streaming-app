const VIDEO_SORT_OPTIONS = [
    "latest",
    "oldest",
    "popular",
];

const getVideoSort = (value) => {
    switch (value) {
        case "latest":
            return {
                createdAt: -1,
                _id: -1,
            };

        case "oldest":
            return {
                createdAt: 1,
                _id: 1,
            };

        case "popular":
            return {
                views: -1,
                createdAt: -1,
                _id: -1,
            };

        default:
            return null;
    }
};

module.exports = {
    VIDEO_SORT_OPTIONS,
    getVideoSort,
};