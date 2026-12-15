const redis = require("./redisClient");
const { HISTORY_LIMIT } = require("./config");

function key(chatId) {
    return `history:${chatId}`;
}

async function getHistory(chatId) {
    try {
        const data = await redis.get(key(chatId));
        return data || [];
    } catch (e) {
        console.error("[history] lecture échouée:", e.message);
        return [];
    }
}

async function addTurn(chatId, role, content) {
    const history = await getHistory(chatId);
    history.push({ role, content });

    const trimmed = history.length > HISTORY_LIMIT ? history.slice(-HISTORY_LIMIT) : history;

    try {
        await redis.set(key(chatId), trimmed);
    } catch (e) {
        console.error("[history] écriture échouée:", e.message);
    }
}

async function resetHistory(chatId) {
    try {
        await redis.del(key(chatId));
    } catch (e) {
        console.error("[history] reset échoué:", e.message);
    }
}

module.exports = { getHistory, addTurn, resetHistory };
