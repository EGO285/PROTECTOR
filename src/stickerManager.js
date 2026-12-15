const fs = require("fs");
const path = require("path");
const { STICKERS_ENABLED, STICKER_PROBABILITY } = require("./config");

const STICKERS_DIR = path.join(__dirname, "..", "assets", "stickers");

// Catalogue émotionnel du pack (21 stickers .webp).
// Les clés sont les émotions que l'IA peut choisir via [STICKER:<clé>].
const STICKER_CATALOG = {
    // Colère / menace (dont yeux laser)
    colere: [
        "eb3f5902-cad4-42d6-8655-2e8f25fc71cf.webp", // yeux laser
        "21dd793d-7fb8-451f-bdc1-8051f1125fb8.webp", // regard intense
    ],
    // Sourire posé / content
    sourire: [
        "98021862-06fb-4257-9526-d0e671df5c20.webp",
        "5858b14d-5ba2-4f16-9ec6-26215ed17f0b.webp",
        "21de9804-4918-4222-a69b-cee754b41ca6.webp",
    ],
    // Grand rire
    rire: [
        "7e6567b8-fbe1-444f-a057-17305193c8df.webp",
    ],
    // Narquois / sourire en coin / clin d'œil
    narquois: [
        "4b92146e-1273-408e-9dd9-ac165b3fd522.webp",
        "56836240-3ad8-4d15-9f45-33500ff87528.webp",
        "cf307895-14d5-4503-8cea-02e10739aacf.webp",
        "dd4c9ad8-344e-4969-90e8-29b85b1a3d4b.webp",
        "9d8ec833-6bfb-4f7e-a3c9-307e26f44ef9.webp",
    ],
    // Arrogant / sûr de lui
    arrogant: [
        "976cbde5-81ae-4599-ba55-77d4dde59b85.webp", // mains sur les hanches
        "5029f71f-1f9b-4d7e-9ef8-563530216a76.webp", // se lèche les lèvres
    ],
    // Gêné / malaise / se mord la lèvre
    gene: [
        "e8cb3bb1-c29b-4963-9844-ccf5244eb846.webp",
        "2b47afb6-b27d-43f6-8295-29cdb674102f.webp",
        "1c918eb2-796c-4764-9913-5f1538967149.webp",
    ],
    // Déçu / dégoûté / blasé
    deception: [
        "1ab5ab16-b37e-497b-8384-5674cc8af890.webp",
        "66de9681-5cb0-4a9f-bfe3-15c305ca3543.webp",
    ],
    // Air innocent
    innocent: [
        "42606e98-e2d0-4125-a001-536b84a5348d.webp",
        "e9958b68-2248-4fad-84da-e4463cd03d59.webp",
    ],
    // Neutre / sérieux
    neutre: [
        "cf3e4ad3-cee1-4b4c-9378-f7e12c5ccb4a.webp",
    ],
};

const VALID_EMOTIONS = Object.keys(STICKER_CATALOG);
const lastStickerByChat = new Map();

function pickStickerBuffer(emotion, chatId) {
    if (!STICKERS_ENABLED) return null;
    if (Math.random() > STICKER_PROBABILITY) return null;

    // Émotion inconnue/absente : on se rabat sur "neutre" pour toujours avoir un sticker.
    let key = emotion && STICKER_CATALOG[emotion] ? emotion : "neutre";

    let candidates = STICKER_CATALOG[key].filter((file) =>
        fs.existsSync(path.join(STICKERS_DIR, file))
    );
    // Si la catégorie n'a aucun fichier dispo, on prend n'importe quel sticker existant.
    if (!candidates.length) {
        candidates = Object.values(STICKER_CATALOG).flat().filter((file) =>
            fs.existsSync(path.join(STICKERS_DIR, file))
        );
    }
    if (!candidates.length) return null;

    const lastUsed = lastStickerByChat.get(chatId);
    const pool = candidates.length > 1 ? candidates.filter((f) => f !== lastUsed) : candidates;
    const chosen = pool[Math.floor(Math.random() * pool.length)];

    lastStickerByChat.set(chatId, chosen);
    return fs.readFileSync(path.join(STICKERS_DIR, chosen));
}

module.exports = { STICKER_CATALOG, VALID_EMOTIONS, pickStickerBuffer };
