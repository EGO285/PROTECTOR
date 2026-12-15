// ============================================================
//  Session WhatsApp (Baileys) stockée dans Upstash Redis
//  -> plus besoin de rescanner le QR après un redéploiement.
//  Powered by STUDIO VORTEX
// ============================================================
const { Redis } = require("@upstash/redis");
const { initAuthCreds, BufferJSON, proto } = require("@whiskeysockets/baileys");
const { SESSION_KEY } = require("./config");

// Client dédié SANS désérialisation auto : on gère nous-mêmes la (dé)sérialisation
// via BufferJSON, car les données Baileys contiennent des Buffers.
const redis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
    automaticDeserialization: false,
});

const HASH = SESSION_KEY; // un seul hash Redis contient creds + toutes les clés de signal

async function writeData(field, value) {
    const str = JSON.stringify(value, BufferJSON.replacer);
    await redis.hset(HASH, { [field]: str });
}
async function readData(field) {
    const raw = await redis.hget(HASH, field);
    if (raw == null) return null;
    try {
        return JSON.parse(typeof raw === "string" ? raw : JSON.stringify(raw), BufferJSON.reviver);
    } catch {
        return null;
    }
}
async function removeData(field) {
    try { await redis.hdel(HASH, field); } catch {}
}

async function useUpstashAuthState() {
    const creds = (await readData("creds")) || initAuthCreds();

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    await Promise.all(
                        ids.map(async (id) => {
                            let value = await readData(`${type}-${id}`);
                            if (type === "app-state-sync-key" && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            data[id] = value;
                        })
                    );
                    return data;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const type in data) {
                        for (const id in data[type]) {
                            const value = data[type][id];
                            const field = `${type}-${id}`;
                            tasks.push(value ? writeData(field, value) : removeData(field));
                        }
                    }
                    await Promise.all(tasks);
                },
            },
        },
        saveCreds: async () => {
            await writeData("creds", creds);
        },
        // Efface toute la session (utile sur déconnexion définitive / logout).
        clearSession: async () => {
            try { await redis.del(HASH); } catch {}
        },
    };
}

module.exports = { useUpstashAuthState };
