const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 50;
const MAX_PAGE = 10000;

const getPagination = (page, limit) => {
    const parsePositiveInteger = (value, defaultValue) => {
        if (value === undefined) {
            return defaultValue;
        }

        if (
            typeof value !== "string" ||
            !/^[1-9]\d*$/.test(value.trim())
        ) {
            return null;
        }

        const number = Number(value);

        return Number.isSafeInteger(number)
            ? number
            : null;
    };

    const currentPage = parsePositiveInteger(
        page,
        DEFAULT_PAGE
    );

    const pageLimit = parsePositiveInteger(
        limit,
        DEFAULT_LIMIT
    );

    if (currentPage === null || currentPage > MAX_PAGE) {
        return {
            error: `Page must be an integer between 1 and ${MAX_PAGE}`,
        };
    }

    if (pageLimit === null || pageLimit > MAX_LIMIT) {
        return {
            error: `Limit must be an integer between 1 and ${MAX_LIMIT}`,
        };
    }

    const skip = (currentPage - 1) * pageLimit;

    return {
        page: currentPage,
        limit: pageLimit,
        skip,
    };
};

module.exports = {
    getPagination,
    DEFAULT_PAGE,
    DEFAULT_LIMIT,
    MAX_LIMIT,
    MAX_PAGE,
};