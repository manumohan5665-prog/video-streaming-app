// Use the same comparison for authentication and quota decisions.
const normalizeEmail = email => email.trim().toLowerCase();

const changesEmail = (user, body) => Object.hasOwn(body ?? {}, "email") &&
    (typeof body.email !== "string" || normalizeEmail(body.email) !== normalizeEmail(user.email));

module.exports = { normalizeEmail, changesEmail };
