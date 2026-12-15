require("dotenv").config();

module.exports = {
    // Identité du bot
    BOT_NAME: process.env.BOT_NAME || "EGO-PROTECTOR",
    CREATOR_NAME: process.env.CREATOR_NAME || "EGO ATLAS",
    STUDIO_NAME: process.env.STUDIO_NAME || "STUDIO VORTEX",

    // Numéro WhatsApp du bot (format international, SANS le + et sans espaces)
    BOT_PHONE_NUMBER: process.env.BOT_PHONE_NUMBER || "22361872227",

    // Identifiant @lid du bot (WhatsApp masque souvent le numéro). On le voit dans les
    // logs quand on tague le bot : [debug] mentionedJids=["...@lid"]. Mets ici le nombre
    // avant @lid. Laisse vide si ton bot n'est pas masqué.
    BOT_LID: (process.env.BOT_LID || "").replace(/[^0-9]/g, ""),

    // Numéro(s) ADMIN du bot = la/les personne(s) que le bot respecte (toi).
    // Sans le +, séparés par des virgules. Le bot est déférent avec eux,
    // arrogant (façon Homelander) avec tout le monde d'autre.
    OWNER_NUMBERS: (process.env.OWNER_NUMBERS || process.env.OWNER_NUMBER || "33665384876")
        .split(",").map((n) => n.replace(/[^0-9]/g, "")).filter(Boolean),
    // Identifiant(s) @lid admin (si ton numéro est masqué en @lid).
    OWNER_LIDS: (process.env.OWNER_LIDS || "")
        .split(",").map((n) => n.replace(/[^0-9]/g, "")).filter(Boolean),

    // Personnalité Homelander (true) ou assistant neutre (false).
    HOMELANDER_MODE: (process.env.HOMELANDER_MODE || "true").toLowerCase() === "true",

    // --- Mode de connexion : QR code (par défaut) ou pairing code ---
    USE_QR_CODE: (process.env.USE_QR_CODE || "true").toLowerCase() === "true",
    QR_SECRET: process.env.QR_SECRET || null,
    PUBLIC_URL: process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${process.env.PORT || 3000}`,
    ON_RENDER: !!process.env.RENDER,

    // --- Groq (cerveau IA, API compatible OpenAI) ---
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GROQ_MODEL: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    GROQ_VISION_MODEL: process.env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct",
    GROQ_MAX_TOKENS: parseInt(process.env.GROQ_MAX_TOKENS || "1200", 10),

    // --- Tavily (recherche web) ---
    TAVILY_API_KEY: process.env.TAVILY_API_KEY,
    WEB_SEARCH_ENABLED: (process.env.WEB_SEARCH_ENABLED || "true").toLowerCase() === "true",
    WEB_SEARCH_MAX_RESULTS: parseInt(process.env.WEB_SEARCH_MAX_RESULTS || "5", 10),

    // --- Stickers contextuels ---
    STICKERS_ENABLED: (process.env.STICKERS_ENABLED || "true").toLowerCase() === "true",
    STICKER_PROBABILITY: parseFloat(process.env.STICKER_PROBABILITY || "1"),

    // Nombre de messages conservés dans l'historique courant par groupe
    HISTORY_LIMIT: parseInt(process.env.HISTORY_LIMIT || "30", 10),

    // Dossier de la session WhatsApp (repli local si Upstash indispo)
    AUTH_FOLDER: process.env.AUTH_FOLDER || "./auth_info",

    // Session WhatsApp stockée dans Upstash (true) -> plus besoin de rescanner le QR
    // après un redéploiement. Mettre false pour revenir au stockage local.
    SESSION_IN_UPSTASH: (process.env.SESSION_IN_UPSTASH || "true").toLowerCase() === "true",
    SESSION_KEY: process.env.SESSION_KEY || "baileys:session:vortex",

    // Préfixe des commandes de groupe
    PREFIX: process.env.PREFIX || "!",

    // Logs détaillés ([debug]...). false = logs propres (défaut en prod).
    DEBUG: (process.env.DEBUG || "false").toLowerCase() === "true",

    RESET_COMMAND: "!reset",
};
