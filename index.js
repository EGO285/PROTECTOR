require("dotenv").config();

const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    downloadMediaMessage,
} = require("@whiskeysockets/baileys");
const { Boom } = require("@hapi/boom");
const pino = require("pino");
const http = require("http");
const crypto = require("crypto");
const QRCode = require("qrcode");

const {
    BOT_NAME,
    CREATOR_NAME,
    STUDIO_NAME,
    AUTH_FOLDER,
    BOT_PHONE_NUMBER,
    BOT_LID,
    OWNER_NUMBERS,
    OWNER_LIDS,
    RESET_COMMAND,
    USE_QR_CODE,
    PUBLIC_URL,
    ON_RENDER,
    SESSION_IN_UPSTASH,
    PREFIX,
    DEBUG,
} = require("./src/config");
const { getHistory, addTurn, resetHistory } = require("./src/history");
const { ajouterRegle, resetRegles, buildReglesContext } = require("./src/reglesMemoire");
const { askAI, analyserImage } = require("./src/aiClient");
const { pickStickerBuffer } = require("./src/stickerManager");
const { useUpstashAuthState } = require("./src/upstashAuth");
const { handleGroupCommand, userPart } = require("./src/groupCommands");
const groupStore = require("./src/groupStore");

// Logs détaillés seulement si DEBUG=true (sinon logs propres).
const dbg = (...a) => { if (DEBUG) console.log(...a); };

const logger = pino({ level: "warn" });

// Jeton secret protégeant l'URL du QR : sans lui, impossible de le voir.
// Fixe QR_SECRET dans les variables d'environnement pour un lien stable,
// sinon un secret aléatoire est généré à chaque démarrage (visible dans les logs).
const QR_SECRET = process.env.QR_SECRET || crypto.randomBytes(12).toString("hex");

let currentQrBuffer = null;

// =========================
// FILET DE SÉCURITÉ ANTI-CRASH
// =========================
// Une erreur non gérée (ex: image cassée, timeout réseau) ne doit jamais
// arrêter tout le processus — on journalise et on continue.
process.on("unhandledRejection", (reason) => {
    console.error("⚠️ Promesse rejetée non gérée (le bot continue de tourner) :", reason);
});
process.on("uncaughtException", (err) => {
    console.error("⚠️ Exception non gérée (le bot continue de tourner) :", err);
});

function isGroupJid(jid) {
    return typeof jid === "string" && jid.endsWith("@g.us");
}

async function extractText(msg) {
    const m = msg.message;
    if (!m) return "";
    return (
        m.conversation ||
        m.extendedTextMessage?.text ||
        m.imageMessage?.caption ||
        m.videoMessage?.caption ||
        ""
    );
}

// Mots-clés qui indiquent l'intention de faire MÉMORISER des règles (plutôt
// qu'une simple question ponctuelle sur l'image)
const MOTS_CLES_MEMORISATION = ["règle", "regle", "retiens", "retenir", "mémorise", "memorise", "sauvegarde", "enregistre"];

function estIntentionMemorisation(texte) {
    const t = texte.toLowerCase();
    return MOTS_CLES_MEMORISATION.some((mot) => t.includes(mot));
}

// =========================
// SERVEUR HTTP — affiche le QR sous forme d'image (protégé par un jeton)
// =========================
const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === "/qr") {
        if (!USE_QR_CODE) {
            res.writeHead(404, { "Content-Type": "text/plain" });
            return res.end("Mode QR désactivé (USE_QR_CODE=false). Le bot utilise le pairing code.\n");
        }
        if (url.searchParams.get("token") !== QR_SECRET) {
            res.writeHead(403, { "Content-Type": "text/plain" });
            return res.end("Accès refusé : jeton invalide.\n");
        }
        if (!currentQrBuffer) {
            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
            return res.end(`<meta http-equiv="refresh" content="5"><p style="font-family:sans-serif">En attente du QR code... (actualisation automatique)</p>`);
        }
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(`
<!DOCTYPE html>
<html>
<head><meta http-equiv="refresh" content="15"><title>${BOT_NAME} — QR Code</title></head>
<body style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;background:#111;font-family:sans-serif;color:#fff;">
    <h2>📱 Scanne ce QR avec WhatsApp</h2>
    <img src="/qr/image.png?token=${QR_SECRET}" alt="QR Code WhatsApp" style="width:320px;height:320px;background:#fff;padding:16px;border-radius:12px;" />
    <p>Page actualisée automatiquement toutes les 15s (le QR expire après ~60s).</p>
</body>
</html>`);
    }

    if (url.pathname === "/qr/image.png") {
        if (!USE_QR_CODE || url.searchParams.get("token") !== QR_SECRET || !currentQrBuffer) {
            res.writeHead(404, { "Content-Type": "text/plain" });
            return res.end("QR indisponible.\n");
        }
        res.writeHead(200, { "Content-Type": "image/png" });
        return res.end(currentQrBuffer);
    }

    if (url.pathname === "/health") {
        res.writeHead(200, { "Content-Type": "text/plain" });
        return res.end("ok\n");
    }

    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(`${BOT_NAME} is running\n`);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => {
    console.log(`Serveur HTTP en écoute sur le port ${PORT}`);

    if (ON_RENDER && PUBLIC_URL.includes("localhost")) {
        console.log("====================================");
        console.log("⚠️⚠️⚠️  AUCUNE URL PUBLIQUE DÉTECTÉE  ⚠️⚠️⚠️");
        console.log("Ce service tourne sur Render mais aucune URL publique n'a été fournie.");
        console.log("C'est presque toujours parce que le service a été créé en");
        console.log("'Background Worker' au lieu de 'Web Service'.");
        console.log("-> Recrée le service sur Render en choisissant 'Web Service',");
        console.log("   ou fixe la variable d'environnement PUBLIC_URL manuellement");
        console.log("   avec l'URL affichée en haut de ton dashboard Render.");
        console.log("====================================");
    }

    if (USE_QR_CODE) {
        console.log("====================================");
        console.log(`      📱 ${BOT_NAME} — MODE QR CODE`);
        console.log("====================================");
        console.log(`Ouvre cette URL pour scanner : ${PUBLIC_URL}/qr?token=${QR_SECRET}`);
        console.log("⚠️ Garde ce lien secret, il permet de lier un appareil au bot.");
        console.log("====================================");
    }

    // --- Keep-alive : empêche le Web Service Render gratuit de s'endormir ---
    // (le plan gratuit met le service en veille après 15 min sans trafic HTTP entrant ;
    // le worker "always-on" n'existe que sur les plans payants de Render)
    if (ON_RENDER && !PUBLIC_URL.includes("localhost")) {
        const PING_INTERVAL_MS = 10 * 60 * 1000; // 10 min (< 15 min avant mise en veille)
        setInterval(() => {
            fetch(`${PUBLIC_URL}/health`).catch((e) => {
                console.error("[keep-alive] Ping échoué:", e.message);
            });
        }, PING_INTERVAL_MS);
        console.log(`💓 Keep-alive activé (ping toutes les ${PING_INTERVAL_MS / 60000} min) pour éviter la mise en veille.`);
    }
});

let reconnectAttempts = 0;

async function startBot() {
    // Session : Upstash (persistante entre redéploiements) ou dossier local.
    let state, saveCreds, clearSession;
    if (SESSION_IN_UPSTASH) {
        ({ state, saveCreds, clearSession } = await useUpstashAuthState());
        console.log("🔐 Session WhatsApp : stockée dans Upstash (pas de rescan au redéploiement).");
    } else {
        ({ state, saveCreds } = await useMultiFileAuthState(AUTH_FOLDER));
        clearSession = async () => {};
        console.log("🔐 Session WhatsApp : stockage local.");
    }

    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        logger,
        printQRInTerminal: false,
        auth: state,
        browser: [BOT_NAME, "Chrome", "1.0.0"],
    });

    // --- Connexion : QR code (par défaut) ou pairing code selon USE_QR_CODE ---
    if (!USE_QR_CODE && !sock.authState.creds.registered) {
        const phone = BOT_PHONE_NUMBER.replace(/[^0-9]/g, "");
        setTimeout(async () => {
            try {
                const code = await sock.requestPairingCode(phone);
                console.log("\n=========================================");
                console.log(` CODE DE JUMELAGE : ${code}`);
                console.log(` WhatsApp > Appareils liés > Lier un appareil`);
                console.log(` > Lier avec un numéro de téléphone`);
                console.log("=========================================\n");
            } catch (err) {
                console.error("Erreur lors de la génération du pairing code:", err);
            }
        }, 3000);
    }

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr && USE_QR_CODE) {
            try {
                currentQrBuffer = await QRCode.toBuffer(qr, { width: 400, margin: 2 });
                console.log(`📱 Nouveau QR disponible : ${PUBLIC_URL}/qr?token=${QR_SECRET}`);
            } catch (e) {
                console.error("Erreur génération QR:", e);
            }
        }

        if (connection === "close") {
            const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
            const loggedOut = statusCode === DisconnectReason.loggedOut;

            if (loggedOut) {
                // Déconnexion définitive : on efface la session pour repartir proprement.
                console.warn("[connexion] Déconnecté définitivement (logout). Nettoyage de la session.");
                await clearSession();
                reconnectAttempts = 0;
                console.warn("➡️  Rescanne le QR pour relier le bot.");
                startBot();
                return;
            }

            // Reconnexion avec backoff progressif (plafonné à 30s).
            reconnectAttempts++;
            const delay = Math.min(30000, 1000 * Math.pow(2, Math.min(reconnectAttempts, 5)));
            console.warn(`[connexion] Fermée (code ${statusCode}). Reconnexion dans ${Math.round(delay / 1000)}s (essai ${reconnectAttempts})...`);
            setTimeout(() => startBot(), delay);
        } else if (connection === "open") {
            reconnectAttempts = 0;
            console.log(`✅ [${BOT_NAME}] Connecté à WhatsApp avec succès !`);
            currentQrBuffer = null;
        }
    });

    sock.ev.on("creds.update", saveCreds);

    // --- Bienvenue / au revoir des membres ---
    sock.ev.on("group-participants.update", async (ev) => {
        try {
            const settings = await groupStore.getSettings(ev.id);
            if (ev.action === "add" && settings.welcome) {
                let meta = null; try { meta = await sock.groupMetadata(ev.id); } catch {}
                const groupName = meta?.subject || "le groupe";
                for (const jid of ev.participants) {
                    const base = settings.welcomeText || "👋 Bienvenue @{user} dans {group} !";
                    const txt = base.replace(/\{user\}/g, `@${userPart(jid)}`).replace(/\{group\}/g, groupName);
                    await sock.sendMessage(ev.id, { text: txt, mentions: [jid] });
                }
            } else if (ev.action === "remove" && settings.goodbye) {
                for (const jid of ev.participants) {
                    const base = settings.goodbyeText || "👋 @{user} a quitté le groupe.";
                    const txt = base.replace(/\{user\}/g, `@${userPart(jid)}`).replace(/\{group\}/g, "");
                    await sock.sendMessage(ev.id, { text: txt, mentions: [jid] });
                }
            }
        } catch (e) { dbg("[welcome/goodbye]", e.message); }
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
        dbg(`[debug] messages.upsert — type=${type}, nombre=${messages.length}`);
        if (type !== "notify") return;

        for (const msg of messages) {
            try {
                await handleMessage(sock, msg);
            } catch (err) {
                console.error("[handleMessage] Erreur:", err);
            }
        }
    });

    return sock;
}

const LINK_REGEX = /(https?:\/\/|chat\.whatsapp\.com\/|wa\.me\/|t\.me\/|\b[a-z0-9-]+\.(com|net|org|io|xyz|me|fr|ml|tk|gg|ru)\b)/i;

function buildMenu() {
    return (
`╔═══════════════════════╗
   🤖 *${BOT_NAME}* — menu
╚═══════════════════════╝

Tague-moi (@) et je réponds. Ce que je sais faire :

💬 *Discuter* — pose-moi n'importe quelle question.
🌐 *Recherche web* — infos récentes avec sources.
🖼️ *Lire une image* — tague-moi sur une image.
⚔️ *Arbitrer les duels RP* — envoie une image des règles avec « retiens ces règles », puis décris un duel.
😎 *Stickers* — une expression à chaque message.

*Commandes générales :*
• \`${PREFIX}menu\` — ce menu
• \`${PREFIX}reset\` — efface l'historique de discussion
• \`${PREFIX}resetregles\` — efface les règles RP

*Gestion de groupe :*
• \`${PREFIX}grouphelp\` — toutes les commandes admin (kick, mute, tagall, antilink, warn...)

_${BOT_NAME} — un produit de ${STUDIO_NAME}, par ${CREATOR_NAME}._`
    );
}

async function handleMessage(sock, msg) {
    if (!msg.message) return;
    if (msg.key.fromMe) return;

    const chatId = msg.key.remoteJid;
    if (!chatId) return;
    const isGroup = isGroupJid(chatId);

    const text = (await extractText(msg)).trim();
    const contextInfo =
        msg.message.extendedTextMessage?.contextInfo ||
        msg.message.imageMessage?.contextInfo ||
        msg.message.videoMessage?.contextInfo;
    const mentionedJids = contextInfo?.mentionedJid || [];
    const senderJid = msg.key.participant || msg.key.remoteJid;

    dbg(`[debug] msg dans ${chatId} groupe=${isGroup} text="${text.slice(0, 60)}"`);

    // ===== ANTI-LIEN (groupes) =====
    if (isGroup && text && LINK_REGEX.test(text)) {
        try {
            const settings = await groupStore.getSettings(chatId);
            if (settings.antilink) {
                const meta = await sock.groupMetadata(chatId).catch(() => null);
                const isAdm = (j) => meta && meta.participants.some((p) => userPart(p.id) === userPart(j) && p.admin);
                const senderAdmin = isAdm(senderJid);
                const botAdmin = isAdm(sock.user?.id) || isAdm(sock.user?.lid);
                if (!senderAdmin && botAdmin) {
                    try { await sock.sendMessage(chatId, { delete: { remoteJid: chatId, fromMe: false, id: msg.key.id, participant: senderJid } }); } catch {}
                    await sock.sendMessage(chatId, { text: `🔗 @${userPart(senderJid)} les liens sont interdits ici.`, mentions: [senderJid] });
                    return;
                }
            }
        } catch (e) { dbg("[antilink]", e.message); }
    }

    // ===== COMMANDES (préfixe) — sans avoir à taguer le bot =====
    if (text.startsWith(PREFIX)) {
        const low = text.slice(PREFIX.length).trim().toLowerCase();
        if (low.startsWith("resetregles")) {
            await resetRegles(chatId);
            return sock.sendMessage(chatId, { text: "🗑️ Règles de RP mémorisées effacées." }, { quoted: msg });
        }
        if (low.startsWith("reset") && !low.startsWith("resetwarn")) {
            await resetHistory(chatId);
            return sock.sendMessage(chatId, { text: "🔄 Historique de discussion réinitialisé." }, { quoted: msg });
        }
        if (low.startsWith("menu") || low.startsWith("help")) {
            return sock.sendMessage(chatId, { text: buildMenu() }, { quoted: msg });
        }
        if (low.startsWith("whoami")) {
            const su = userPart(senderJid);
            const sameNum = (a, b) => { a = String(a); b = String(b); return a === b || a.replace(/^(\d{2})0/, "$1") === b.replace(/^(\d{2})0/, "$1"); };
            const owner = OWNER_NUMBERS.some((n) => sameNum(n, su)) || OWNER_LIDS.includes(su);
            return sock.sendMessage(chatId, { text:
                `🪪 Identifiant vu par le bot : *${su}*\n🆔 JID : ${senderJid}\n👑 Reconnu comme admin : ${owner ? "oui ✅" : "non ❌"}\n\n${owner ? "" : "_Pour que je te respecte : mets ce numéro/identifiant dans OWNER_NUMBERS ou OWNER_LIDS._"}` }, { quoted: msg });
        }
        const handled = await handleGroupCommand({ sock, msg, chatId, text, isGroup, senderJid, mentionedJids, contextInfo });
        if (handled) return;
        return; // commande inconnue : on ignore (évite que l'IA réponde à "!xyz")
    }

    // ===== IA : uniquement en groupe, et seulement si tagué / réponse au bot =====
    if (!isGroup) return;

    const botNumber = userPart(sock.user?.id);
    const botLid = userPart(sock.user?.lid) || BOT_LID || "";
    const isMentioned = mentionedJids.some((jid) => {
        const u = userPart(jid);
        return u === botNumber || (botLid && u === botLid);
    });
    const qp = userPart(contextInfo?.participant);
    const isReplyToBot = qp && (qp === botNumber || (botLid && qp === botLid));
    if (!isMentioned && !isReplyToBot) return;

    // Est-ce le numéro admin (celui que le bot respecte) ?
    const su = userPart(senderJid);
    const sameNum = (a, b) => { a = String(a); b = String(b); return a === b || a.replace(/^(\d{2})0/, "$1") === b.replace(/^(\d{2})0/, "$1"); };
    const isOwner = OWNER_NUMBERS.some((n) => sameNum(n, su)) || OWNER_LIDS.includes(su);

    const cleanText = text.replace(/@\d+/g, "").trim();
    await sock.sendPresenceUpdate("composing", chatId);

    // --- Image (analyse ou mémorisation de règles RP) ---
    const quoted = contextInfo?.quotedMessage;
    const imageMessage = msg.message.imageMessage || quoted?.imageMessage;
    if (imageMessage) {
        try {
            const fakeMsg = msg.message.imageMessage ? msg : { key: contextInfo, message: quoted };
            const buffer = await downloadMediaMessage(fakeMsg, "buffer", {});
            const base64Data = buffer.toString("base64");
            const mediaType = imageMessage.mimetype || "image/jpeg";
            const veutMemoriser = estIntentionMemorisation(cleanText || "");
            const instruction = veutMemoriser
                ? `Un membre du groupe te transmet cette image et veut que tu mémorises les règles de RP qu'elle contient (consigne donnée : "${cleanText || "(aucune consigne précise)"}"). Analyse l'image et rédige un résumé clair et structuré des règles (système de points de vie, dégâts, capacités, contraintes, etc.) que tu pourras réutiliser plus tard pour arbitrer des duels. Réponds uniquement avec ce résumé structuré.`
                : `Un membre du groupe te tague sur cette image avec ce message : "${cleanText || "(aucun message)"}". Réponds naturellement à sa demande à propos de cette image.`;
            const analyse = await analyserImage(base64Data, mediaType, instruction, isOwner);
            if (veutMemoriser) {
                await ajouterRegle(chatId, analyse);
                await sock.sendMessage(chatId, { text: `📋 Règles enregistrées ! Voici ce que j'ai retenu :\n\n${analyse}\n\n_Je m'en servirai pour arbitrer les duels de ce groupe._` }, { quoted: msg });
            } else {
                await sock.sendMessage(chatId, { text: analyse }, { quoted: msg });
            }
        } catch (err) {
            console.error("[image] Erreur d'analyse:", err);
            await sock.sendMessage(chatId, { text: "❌ Je n'ai pas réussi à analyser cette image, réessaie." }, { quoted: msg });
        }
        await sock.sendPresenceUpdate("paused", chatId);
        return;
    }

    // --- Texte ---
    if (!cleanText) { await sock.sendPresenceUpdate("paused", chatId); return; }

    const history = await getHistory(chatId);
    const messages = [...history, { role: "user", content: cleanText }];
    const reglesContext = await buildReglesContext(chatId);
    const { text: reply, emotion } = await askAI(messages, reglesContext, isOwner);

    await addTurn(chatId, "user", cleanText);
    await addTurn(chatId, "assistant", reply);
    await sock.sendMessage(chatId, { text: reply }, { quoted: msg });

    const stickerBuffer = pickStickerBuffer(emotion, chatId);
    if (stickerBuffer) await sock.sendMessage(chatId, { sticker: stickerBuffer });
    await sock.sendPresenceUpdate("paused", chatId);
}

startBot().catch((err) => console.error("Erreur au démarrage:", err));
