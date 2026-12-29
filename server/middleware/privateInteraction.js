function privateResponse(req, res, next) {
    res.set("Cache-Control", "private, no-store");
    next();
}

// These mutations take the account from authentication and the video from the path.
function emptyPayload(req, res, next) {
    const hasPayload = req.headers["transfer-encoding"] || Number(req.headers["content-length"]) > 0;
    if (hasPayload && (!req.body || Array.isArray(req.body) || Object.keys(req.body).length)) {
        return res.status(400).json({ success: false, message: "No request fields are supported" });
    }
    next();
}

module.exports = { privateResponse, emptyPayload };
