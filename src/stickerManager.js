const fs = require("fs");
const path = require("path");
const { STICKERS_ENABLED, STICKER_PROBABILITY } = require("./config");

const STICKERS_DIR = path.join(__dirname, "..", "assets", "stickers");

// Catalogue émotionnel des 20 stickers .webp extraits du pack WhatsApp
const STICKER_CATALOG = {
    laser_furious: [
        "eb3f5902-cad4-42d6-8655-2e8f25fc71cf.webp",
        "9d8ec833-6bfb-4f7e-a3c9-307e26f44ef9.webp",
    ],
    laser_smug: [
        "4b92146e-1273-408e-9dd9-ac165b3fd522.webp",
    ],
    laughing: [
        "7e6567b8-fbe1-444f-a057-17305193c8df.webp",
        "98021862-06fb-4257-9526-d0e671df5c20.webp",
    ],
    crying_cringe: [
        "66de9681-5cb0-4a9f-bfe3-15c305ca3543.webp",
        "1c918eb2-796c-4764-9913-5f1538967149.webp",
    ],
    disappointed_done: [
        "5858b14d-5ba2-4f16-9ec6-26215ed17f0b.webp",
        "21dd793d-7fb8-451f-bdc1-8051f1125fb8.webp",
        "1ab5ab16-b37e-497b-8384-5674cc8af890.webp",
    ],
    smug_wink: [
        "56836240-3ad8-4d15-9f45-33500ff87528.webp",
        "cf307895-14d5-4503-8cea-02e10739aacf.webp",
        "dd4c9ad8-344e-4969-90e8-29b85b1a3d4b.webp",
    ],
    cocky_lick: [
        "5029f71f-1f9b-4d7e-9ef8-563530216a76.webp",
    ],
    awkward_lipbite: [
        "e8cb3bb1-c29b-4963-9844-ccf5244eb846.webp",
        "2b47afb6-b27d-43f6-8295-29cdb674102f.webp",
        "21de9804-4918-4222-a69b-cee754b41ca6.webp",
    ],
    innocent_hands: [
        "42606e98-e2d0-4125-a001-536b84a5348d.webp",
        "e9958b68-2248-4fad-84da-e4463cd03d59.webp",
        "976cbde5-81ae-4599-ba55-77d4dde59b85.webp",
    ],
};

const VALID_EMOTIONS = Object.keys(STICKER_CATALOG);
const lastStickerByChat = new Map();

function pickStickerBuffer(emotion, chatId) {
    if (!STICKERS_ENABLED || !emotion || !STICKER_CATALOG[emotion]) return null;
    if (Math.random() > STICKER_PROBABILITY) return null;

    const candidates = STICKER_CATALOG[emotion].filter((file) =>
        fs.existsSync(path.join(STICKERS_DIR, file))
    );
    if (!candidates.length) return null;

    const lastUsed = lastStickerByChat.get(chatId);
    const pool = candidates.length > 1 ? candidates.filter((f) => f !== lastUsed) : candidates;
    const chosen = pool[Math.floor(Math.random() * pool.length)];

    lastStickerByChat.set(chatId, chosen);
    return fs.readFileSync(path.join(STICKERS_DIR, chosen));
}

module.exports = { STICKER_CATALOG, VALID_EMOTIONS, pickStickerBuffer };
