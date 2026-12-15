require("dotenv").config();

module.exports = {
    // Identité du bot
    BOT_NAME: process.env.BOT_NAME || "EGO-PROTECTOR",
    CREATOR_NAME: process.env.CREATOR_NAME || "EGO ATLAS",
    STUDIO_NAME: process.env.STUDIO_NAME || "STUDIO VORTEX",

    // Numéro WhatsApp du bot (format international, SANS le + et sans espaces)
    BOT_PHONE_NUMBER: process.env.BOT_PHONE_NUMBER || "22361872227",

    // --- Mode de connexion : QR code (par défaut) ou pairing code ---
    USE_QR_CODE: (process.env.USE_QR_CODE || "true").toLowerCase() === "true",
    QR_SECRET: process.env.QR_SECRET || null,
    PUBLIC_URL: process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${process.env.PORT || 3000}`,
    ON_RENDER: !!process.env.RENDER,

    // --- Anthropic (Claude) ---
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
    ANTHROPIC_MAX_TOKENS: parseInt(process.env.ANTHROPIC_MAX_TOKENS || "1200", 10),
    WEB_SEARCH_ENABLED: (process.env.WEB_SEARCH_ENABLED || "true").toLowerCase() === "true",

    // --- Stickers contextuels ---
    STICKERS_ENABLED: (process.env.STICKERS_ENABLED || "true").toLowerCase() === "true",
    STICKER_PROBABILITY: parseFloat(process.env.STICKER_PROBABILITY || "0.65"),

    // Nombre de messages conservés dans l'historique courant par groupe
    HISTORY_LIMIT: parseInt(process.env.HISTORY_LIMIT || "30", 10),

    // Dossier de la session WhatsApp (reste en local)
    AUTH_FOLDER: process.env.AUTH_FOLDER || "./auth_info",

    RESET_COMMAND: "!reset",
};
