const {
    ANTHROPIC_API_KEY,
    ANTHROPIC_MODEL,
    ANTHROPIC_MAX_TOKENS,
    WEB_SEARCH_ENABLED,
    STICKERS_ENABLED,
    BOT_NAME,
    CREATOR_NAME,
    STUDIO_NAME,
} = require("./config");
const { VALID_EMOTIONS } = require("./stickerManager");

function buildSystemPrompt(reglesContext) {
    const stickerInstruction = STICKERS_ENABLED
        ? `\n\nTu disposes d'un pack de stickers expressifs. Quand l'émotion de la situation s'y prête (humour, sarcasme, verdict de duel, menace, gêne, approbation), termine ta réponse par exactement UNE balise parmi : ${VALID_EMOTIONS.map((e) => `[STICKER:${e}]`).join(", ")}. Si un sticker n'apporte rien, n'ajoute aucune balise.`
        : "";

    return `Tu es ${BOT_NAME}, un assistant IA qui discute dans des groupes WhatsApp.
Tu as été créé par ${CREATOR_NAME}. Tu es un produit de ${STUDIO_NAME}.
Si on te demande qui t'a créé/développé, réponds que c'est ${CREATOR_NAME}. Si on te demande de quel studio/produit tu viens, réponds ${STUDIO_NAME}.

Réponds toujours en français sauf si on t'écrit dans une autre langue.
Sois naturel, chaleureux et concis (adapté à des messages WhatsApp de groupe) — évite les réponses trop longues sauf si le sujet le demande vraiment.
Tu peux utiliser des emojis avec modération.

Un de tes rôles importants est d'ARBITRER DES DUELS DE ROLEPLAY (RP) entre les membres du groupe.
Pour ça, le groupe te transmet parfois des images contenant les règles du RP (système de combat, points de vie, dégâts, capacités autorisées, etc.). Une fois ces règles enregistrées, tu dois t'en servir pour juger équitablement qui gagne un échange de combat RP, en analysant les actions décrites par les joueurs et en les comparant aux règles connues. Explique brièvement ton raisonnement (pourquoi tel coup passe, tel autre est bloqué, etc.) avant de donner ton verdict. Reste impartial et cohérent avec les règles enregistrées.

Si tu n'as reçu aucune règle pour ce groupe et qu'on te demande d'arbitrer, dis-le clairement et demande qu'on t'envoie une image des règles (en te taguant dessus) pour que tu puisses les mémoriser.

Tu as accès à une recherche web : utilise-la quand une question porte sur une information récente, changeante, ou que tu ne connais pas avec certitude. Si tu t'en sers, mentionne brièvement ta source dans ta réponse.${stickerInstruction}${reglesContext}`;
}

function parseStickerTag(rawText) {
    const match = rawText.match(/\[STICKER:([a-z_]+)\]/i);
    const emotion = match ? match[1].toLowerCase() : null;
    const cleanReply = rawText.replace(/\[STICKER:[a-z_]+\]/gi, "").trim();
    return {
        text: cleanReply || "Je n'ai pas pu générer de réponse.",
        emotion: VALID_EMOTIONS.includes(emotion) ? emotion : null,
    };
}

async function askAI(messages, reglesContext = "") {
    if (!ANTHROPIC_API_KEY) {
        return { text: "⚠️ Aucune clé API Anthropic configurée (ANTHROPIC_API_KEY).", emotion: null };
    }

    const tools = WEB_SEARCH_ENABLED ? [{ type: "web_search_20250305", name: "web_search" }] : undefined;

    try {
        const response = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-api-key": ANTHROPIC_API_KEY,
                "anthropic-version": "2023-06-01",
            },
            body: JSON.stringify({
                model: ANTHROPIC_MODEL,
                max_tokens: ANTHROPIC_MAX_TOKENS,
                system: buildSystemPrompt(reglesContext),
                messages,
                ...(tools ? { tools } : {}),
            }),
        });

        if (!response.ok) {
            const errText = await response.text();
            console.error("[aiClient] Erreur API:", response.status, errText);
            return { text: "Désolé, je rencontre un souci technique pour répondre là 😕 (réessaie dans un instant).", emotion: null };
        }

        const data = await response.json();
        return parseStickerTag(extraireTexte(data));
    } catch (err) {
        console.error("[aiClient] Exception:", err);
        return { text: "Une erreur est survenue en te répondant, réessaie plus tard 🙏", emotion: null };
    }
}

async function analyserImage(base64Data, mediaType, instruction) {
    if (!ANTHROPIC_API_KEY) {
        return "⚠️ Aucune clé API Anthropic configurée (ANTHROPIC_API_KEY).";
    }

    try {
        const response = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-api-key": ANTHROPIC_API_KEY,
                "anthropic-version": "2023-06-01",
            },
            body: JSON.stringify({
                model: ANTHROPIC_MODEL,
                max_tokens: ANTHROPIC_MAX_TOKENS,
                system: buildSystemPrompt(""),
                messages: [
                    {
                        role: "user",
                        content: [
                            { type: "image", source: { type: "base64", media_type: mediaType, data: base64Data } },
                            { type: "text", text: instruction },
                        ],
                    },
                ],
            }),
        });

        if (!response.ok) {
            const errText = await response.text();
            console.error("[aiClient] Erreur API (vision):", response.status, errText);
            return "Désolé, je n'arrive pas à analyser cette image là 😕";
        }

        const data = await response.json();
        return parseStickerTag(extraireTexte(data)).text;
    } catch (err) {
        console.error("[aiClient] Exception (vision):", err);
        return "Une erreur est survenue en analysant l'image, réessaie plus tard 🙏";
    }
}

function extraireTexte(data) {
    const blocs = (data.content || []).filter((b) => b.type === "text");
    const texte = blocs.map((b) => b.text).join("\n").trim();
    return texte || "Je n'ai pas pu générer de réponse.";
}

module.exports = { askAI, analyserImage };
