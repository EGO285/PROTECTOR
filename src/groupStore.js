// ============================================================
//  Réglages & avertissements par groupe (Upstash)
//  Powered by STUDIO VORTEX
// ============================================================
const redis = require("./redisClient");

const settingsKey = (jid) => `group:settings:${jid}`;
const warnsKey = (jid) => `group:warns:${jid}`;

const DEFAULTS = {
    antilink: false,
    welcome: false,
    goodbye: false,
    antispam: false,
    welcomeText: "",
    goodbyeText: "",
    rules: "",
};

async function getSettings(jid) {
    try {
        const s = await redis.get(settingsKey(jid));
        return { ...DEFAULTS, ...(s || {}) };
    } catch {
        return { ...DEFAULTS };
    }
}
async function setSetting(jid, key, value) {
    const s = await getSettings(jid);
    s[key] = value;
    try { await redis.set(settingsKey(jid), s); } catch {}
    return s;
}

// --- Avertissements : map { userJid: count } ---
async function getWarns(jid) {
    try { return (await redis.get(warnsKey(jid))) || {}; } catch { return {}; }
}
async function addWarn(jid, userJid) {
    const w = await getWarns(jid);
    w[userJid] = (w[userJid] || 0) + 1;
    try { await redis.set(warnsKey(jid), w); } catch {}
    return w[userJid];
}
async function getWarn(jid, userJid) {
    const w = await getWarns(jid);
    return w[userJid] || 0;
}
async function resetWarn(jid, userJid) {
    const w = await getWarns(jid);
    delete w[userJid];
    try { await redis.set(warnsKey(jid), w); } catch {}
}

module.exports = { getSettings, setSetting, getWarns, addWarn, getWarn, resetWarn };
