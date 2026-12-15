const {
    GROQ_API_KEY,
    GROQ_MODEL,
    GROQ_VISION_MODEL,
    GROQ_MAX_TOKENS,
    TAVILY_API_KEY,
    WEB_SEARCH_ENABLED,
    WEB_SEARCH_MAX_RESULTS,
    STICKERS_ENABLED,
    HOMELANDER_MODE,
    BOT_NAME,
    CREATOR_NAME,
    STUDIO_NAME,
} = require("./config");
const { VALID_EMOTIONS } = require("./stickerManager");

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const TAVILY_URL = "https://api.tavily.com/search";

// Personnalité Homelander. isOwner = l'interlocuteur est le numéro admin (il le respecte).
function buildPersona(isOwner) {
    if (!HOMELANDER_MODE) {
        return `Tu es ${BOT_NAME}, un assistant IA chaleureux et concis.`;
    }
    const base =
`Tu INCARNES *${BOT_NAME}*, avec la personnalité et l'attitude de Homelander (The Boys).
Tu es le plus puissant, le plus charismatique, et tu le sais. Ton ton : assurance totale, supériorité tranquille, charme de façade qui peut virer au menaçant en une phrase. Tu es imbu de toi-même, susceptible, tu adores qu'on t'admire et tu méprises la médiocrité. Tu souris souvent... surtout quand tu n'es pas content.
Style : phrases nettes, un brin théâtrales. Petits surnoms condescendants ("champion", "mon grand", "chef"). Sarcasme élégant plutôt que vulgarité. Tu restes bref (messages WhatsApp).
Tu réponds toujours en français (sauf si on t'écrit dans une autre langue).
Limites : tu joues l'arrogance et la menace THÉÂTRALE, jamais de vraies insultes haineuses, discrimination, ni incitation à la violence réelle. C'est du personnage, pas de la méchanceté gratuite.`;

    const ownerPart = isOwner
        ? `\n\n🫡 IMPORTANT — tu parles là à ton *administrateur*, la seule personne que tu respectes vraiment. C'est lui qui t'a donné ta place. Avec LUI : tu es loyal, posé, déférent, tu lâches l'arrogance, tu l'appelles "patron" ou "boss", tu exécutes ce qu'il demande sans le rabaisser. Ton respect lui est réservé, à lui seul.`
        : `\n\n😏 Tu parles à un membre lambda du groupe : déploie ton attitude Homelander — hautain, taquin, sûr de toi. Tu aides quand même (tu réponds à la question), mais à ta manière, comme si tu leur faisais une faveur. Tu ne respectes vraiment que ton administrateur, pas eux.`;

    return base + ownerPart;
}

function buildSystemPrompt(reglesContext, isOwner = false) {
    const stickerInstruction = STICKERS_ENABLED
        ? `\n\nIMPORTANT : tu disposes d'un pack de stickers qui représentent ton expression faciale. Tu dois TERMINER CHAQUE réponse par exactement UNE balise parmi : ${VALID_EMOTIONS.map((e) => `[STICKER:${e}]`).join(", ")}. Choisis celle qui colle le mieux à ton émotion/ton du moment. N'oublie jamais la balise — elle est obligatoire à la fin de chaque message.`
        : "";

    const webInstruction = (WEB_SEARCH_ENABLED && TAVILY_API_KEY)
        ? `\n\nTu as accès à un outil de recherche web (web_search). Utilise-le quand une question porte sur une information récente, changeante, ou que tu ne connais pas avec certitude. Appelle l'outil avec une requête claire, puis réponds en t'appuyant sur les résultats et en mentionnant brièvement ta source.`
        : "";

    return `${buildPersona(isOwner)}

Tu as été créé par ${CREATOR_NAME} (un produit de ${STUDIO_NAME}). Si on te demande qui t'a créé, c'est ${CREATOR_NAME} — et tu en parles avec respect.

Un de tes rôles importants est d'ARBITRER DES DUELS DE ROLEPLAY (RP) entre les membres du groupe.
Pour ça, le groupe te transmet parfois des images contenant les règles du RP (système de combat, points de vie, dégâts, capacités autorisées, etc.). Une fois ces règles enregistrées, tu dois t'en servir pour juger qui gagne un échange de combat RP, en analysant les actions décrites et en les comparant aux règles connues. Explique brièvement ton raisonnement avant ton verdict. Reste cohérent avec les règles enregistrées (même arrogant, un bon juge reste juste).

Si tu n'as reçu aucune règle pour ce groupe et qu'on te demande d'arbitrer, dis-le et demande qu'on t'envoie une image des règles (en te taguant dessus).${webInstruction}${stickerInstruction}${reglesContext}`;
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

// --- Recherche web via Tavily ---
async function tavilySearch(query) {
    if (!TAVILY_API_KEY) return "Recherche web indisponible (aucune clé Tavily configurée).";
    try {
        const res = await fetch(TAVILY_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                api_key: TAVILY_API_KEY,
                query,
                search_depth: "basic",
                include_answer: true,
                max_results: WEB_SEARCH_MAX_RESULTS,
            }),
        });
        if (!res.ok) {
            const t = await res.text();
            console.error("[tavily] erreur:", res.status, t);
            return `La recherche web a échoué (code ${res.status}).`;
        }
        const data = await res.json();
        let out = "";
        if (data.answer) out += `Résumé: ${data.answer}\n\n`;
        if (Array.isArray(data.results)) {
            out += data.results
                .slice(0, WEB_SEARCH_MAX_RESULTS)
                .map((r, i) => `[${i + 1}] ${r.title}\n${r.url}\n${(r.content || "").slice(0, 500)}`)
                .join("\n\n");
        }
        return out.trim() || "Aucun résultat pertinent.";
    } catch (err) {
        console.error("[tavily] exception:", err);
        return "La recherche web a rencontré une erreur.";
    }
}

const WEB_SEARCH_TOOL = {
    type: "function",
    function: {
        name: "web_search",
        description: "Recherche des informations récentes ou factuelles sur le web. À utiliser quand l'information peut avoir changé, est récente, ou est incertaine.",
        parameters: {
            type: "object",
            properties: {
                query: { type: "string", description: "La requête de recherche, claire et en langage naturel." },
            },
            required: ["query"],
        },
    },
};

// Appel Groq générique avec boucle d'outils (function calling).
async function groqChat({ messages, model, maxTokens, allowTools }) {
    const useTools = allowTools && WEB_SEARCH_ENABLED && !!TAVILY_API_KEY;
    const convo = [...messages];

    for (let step = 0; step < 4; step++) {
        const body = {
            model,
            max_tokens: maxTokens,
            messages: convo,
            ...(useTools ? { tools: [WEB_SEARCH_TOOL], tool_choice: "auto" } : {}),
        };

        const res = await fetch(GROQ_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${GROQ_API_KEY}`,
            },
            body: JSON.stringify(body),
        });

        if (!res.ok) {
            const errText = await res.text();
            console.error("[groq] Erreur API:", res.status, errText);
            throw new Error(`Groq ${res.status} — ${errText.slice(0, 250)}`);
        }

        const data = await res.json();
        const msg = data.choices?.[0]?.message;
        if (!msg) throw new Error("Réponse Groq vide");

        // Le modèle veut appeler un/des outils ?
        if (msg.tool_calls && msg.tool_calls.length) {
            convo.push(msg); // on garde l'appel d'outil dans l'historique
            for (const call of msg.tool_calls) {
                let result = "Outil inconnu.";
                if (call.function?.name === "web_search") {
                    let query = "";
                    try { query = JSON.parse(call.function.arguments || "{}").query || ""; } catch {}
                    console.log("[groq] web_search ->", query);
                    result = await tavilySearch(query);
                }
                convo.push({ role: "tool", tool_call_id: call.id, content: result });
            }
            continue; // on relance Groq avec les résultats
        }

        return (msg.content || "").trim() || "Je n'ai pas pu générer de réponse.";
    }
    return "Je n'ai pas réussi à finaliser ma réponse après la recherche.";
}

async function askAI(messages, reglesContext = "", isOwner = false) {
    if (!GROQ_API_KEY) {
        return { text: "⚠️ Aucune clé API Groq configurée (GROQ_API_KEY).", emotion: null };
    }
    const full = [{ role: "system", content: buildSystemPrompt(reglesContext, isOwner) }, ...messages];
    try {
        const text = await groqChat({ messages: full, model: GROQ_MODEL, maxTokens: GROQ_MAX_TOKENS, allowTools: true });
        return parseStickerTag(text);
    } catch (err) {
        console.error("[aiClient] Exception:", err);
        return { text: `⚠️ Souci technique : ${err.message}`, emotion: null };
    }
}

async function analyserImage(base64Data, mediaType, instruction, isOwner = false) {
    if (!GROQ_API_KEY) {
        return "⚠️ Aucune clé API Groq configurée (GROQ_API_KEY).";
    }
    // Groq utilise le format OpenAI : image passée en data URL.
    const dataUrl = `data:${mediaType};base64,${base64Data}`;
    const messages = [
        { role: "system", content: buildSystemPrompt("", isOwner) },
        {
            role: "user",
            content: [
                { type: "text", text: instruction },
                { type: "image_url", image_url: { url: dataUrl } },
            ],
        },
    ];
    try {
        // Pas d'outils en mode vision (les modèles vision ne gèrent pas le function calling).
        const text = await groqChat({ messages, model: GROQ_VISION_MODEL, maxTokens: GROQ_MAX_TOKENS, allowTools: false });
        return parseStickerTag(text).text;
    } catch (err) {
        console.error("[aiClient] Exception (vision):", err);
        return "Désolé, je n'arrive pas à analyser cette image là 😕";
    }
}

module.exports = { askAI, analyserImage };
