const redis = require("./redisClient");

function key(chatId) {
    return `regles:${chatId}`;
}

async function getRegles(chatId) {
    try {
        const data = await redis.get(key(chatId));
        return data || [];
    } catch (e) {
        console.error("[reglesMemoire] lecture échouée:", e.message);
        return [];
    }
}

async function ajouterRegle(chatId, resume) {
    const regles = await getRegles(chatId);
    regles.push({ resume, date: new Date().toISOString() });

    try {
        await redis.set(key(chatId), regles);
    } catch (e) {
        console.error("[reglesMemoire] écriture échouée:", e.message);
    }
}

async function resetRegles(chatId) {
    try {
        await redis.del(key(chatId));
    } catch (e) {
        console.error("[reglesMemoire] reset échoué:", e.message);
    }
}

// Construit un bloc de texte à injecter dans le prompt système, résumant
// toutes les règles connues pour ce groupe (vide si aucune règle enregistrée)
async function buildReglesContext(chatId) {
    const regles = await getRegles(chatId);
    if (!regles.length) return "";

    const bloc = regles
        .map((r, i) => `Règle enregistrée #${i + 1} (${new Date(r.date).toLocaleDateString("fr-FR")}) :\n${r.resume}`)
        .join("\n\n");

    return `\n\nVoici les règles de RP que ce groupe t'a déjà transmises (via des images analysées précédemment). Utilise-les pour arbitrer les duels et faire respecter le règlement :\n\n${bloc}`;
}

module.exports = { getRegles, ajouterRegle, resetRegles, buildReglesContext };
