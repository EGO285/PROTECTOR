// ============================================================
//  Commandes de gestion de groupe (30+)
//  Powered by STUDIO VORTEX
// ============================================================
const { downloadMediaMessage } = require("@whiskeysockets/baileys");
const store = require("./groupStore");
const { BOT_NAME, PREFIX } = require("./config");

const userPart = (j) => String(j || "").split("@")[0].split(":")[0];

async function getMeta(sock, jid) {
    try { return await sock.groupMetadata(jid); } catch { return null; }
}
function participantIsAdmin(meta, jid) {
    if (!meta) return false;
    const u = userPart(jid);
    return meta.participants.some(
        (p) => userPart(p.id) === u && (p.admin === "admin" || p.admin === "superadmin")
    );
}
function listAdmins(meta) {
    return meta ? meta.participants.filter((p) => p.admin).map((p) => p.id) : [];
}
// Cible(s) d'une commande : mentions > message cité > numéros en argument.
function resolveTargets(ctx) {
    const { mentionedJids, contextInfo, args } = ctx;
    if (mentionedJids && mentionedJids.length) return mentionedJids;
    if (contextInfo?.participant) return [contextInfo.participant];
    const nums = (args || []).filter((a) => /^\d{6,}$/.test(a.replace(/[^0-9]/g, "")));
    return nums.map((n) => `${n.replace(/[^0-9]/g, "")}@s.whatsapp.net`);
}

// Renvoie true si un message de commande a été traité.
async function handleGroupCommand(ctx) {
    const { sock, chatId, text, isGroup, senderJid, contextInfo } = ctx;
    const body = (text || "").trim();
    if (!body.startsWith(PREFIX)) return false;

    const parts = body.slice(PREFIX.length).trim().split(/\s+/);
    const cmd = (parts.shift() || "").toLowerCase();
    const args = parts;
    const rawArg = body.slice(PREFIX.length + cmd.length).trim();
    ctx.args = args;

    const reply = (t, extra = {}) => sock.sendMessage(chatId, { text: t, ...extra }, { quoted: ctx.msg });

    // Commandes nécessitant un contexte de groupe.
    const GROUP_CMDS = new Set([
        "kick", "ban", "add", "promote", "demote", "mute", "unmute", "lock", "unlock",
        "setname", "setdesc", "setppic", "link", "invite", "revoke", "tagall", "everyone",
        "hidetag", "tagadmins", "antilink", "welcome", "goodbye", "setwelcome", "setgoodbye",
        "setrules", "rules", "antispam", "warn", "warnings", "resetwarn", "groupinfo",
        "admins", "membercount", "infos", "del", "poll", "grouphelp",
    ]);
    if (!GROUP_CMDS.has(cmd)) return false;
    if (!isGroup) { await reply("⚠️ Cette commande ne marche que dans un groupe."); return true; }

    const meta = await getMeta(sock, chatId);
    const senderAdmin = participantIsAdmin(meta, senderJid);
    const botJid = sock.user?.id;
    const botAdmin = participantIsAdmin(meta, botJid) || participantIsAdmin(meta, sock.user?.lid);

    const needAdmin = () => {
        if (!senderAdmin) { reply("⛔ Réservé aux admins du groupe."); return false; }
        return true;
    };
    const needBotAdmin = () => {
        if (!botAdmin) { reply(`⚠️ Je dois être *admin du groupe* pour faire ça. Passe-moi admin puis réessaie.`); return false; }
        return true;
    };

    switch (cmd) {
        // ---------- INFOS (tout le monde) ----------
        case "grouphelp": {
            await reply(groupHelp());
            return true;
        }
        case "groupinfo": {
            if (!meta) { await reply("❓ Impossible de lire les infos du groupe."); return true; }
            const admins = listAdmins(meta).length;
            await reply(
                `╔═══════════════════╗\n   📋 *INFOS GROUPE*\n╚═══════════════════╝\n\n` +
                `🏷️ Nom : *${meta.subject}*\n` +
                `👥 Membres : ${meta.participants.length}\n` +
                `🛡️ Admins : ${admins}\n` +
                `🆔 ${chatId.split("@")[0]}\n` +
                (meta.desc ? `\n📝 ${meta.desc}` : "")
            );
            return true;
        }
        case "admins": {
            if (!meta) { await reply("❓ Lecture impossible."); return true; }
            const admins = listAdmins(meta);
            await reply(
                `🛡️ *Admins du groupe* (${admins.length}) :\n\n` +
                admins.map((a, i) => `${i + 1}. @${userPart(a)}`).join("\n"),
                { mentions: admins }
            );
            return true;
        }
        case "membercount":
        case "infos": {
            if (!meta) { await reply("❓ Lecture impossible."); return true; }
            await reply(`👥 Ce groupe compte *${meta.participants.length}* membres.`);
            return true;
        }
        case "rules": {
            const s = await store.getSettings(chatId);
            await reply(s.rules ? `📜 *Règles du groupe :*\n\n${s.rules}` : "📭 Aucune règle définie. Un admin peut en mettre avec `!setrules <texte>`.");
            return true;
        }

        // ---------- MODÉRATION (admin + bot admin) ----------
        case "kick":
        case "ban": {
            if (!needAdmin() || !needBotAdmin()) return true;
            const targets = resolveTargets({ ...ctx, args });
            if (!targets.length) { await reply("⚠️ Mentionne la personne ou réponds à son message. Ex : `!kick @membre`"); return true; }
            try { await sock.groupParticipantsUpdate(chatId, targets, "remove"); await reply(`🔨 Membre(s) expulsé(s) : ${targets.map((t) => "@" + userPart(t)).join(" ")}`, { mentions: targets }); }
            catch { await reply("❌ Échec de l'expulsion (je dois être admin, et la cible ne doit pas être admin)."); }
            return true;
        }
        case "add": {
            if (!needAdmin() || !needBotAdmin()) return true;
            const nums = args.map((a) => a.replace(/[^0-9]/g, "")).filter((n) => n.length >= 6);
            if (!nums.length) { await reply("⚠️ Donne un numéro. Ex : `!add 33612345678`"); return true; }
            const jids = nums.map((n) => `${n}@s.whatsapp.net`);
            try { await sock.groupParticipantsUpdate(chatId, jids, "add"); await reply(`➕ Ajout tenté : ${nums.join(", ")}`); }
            catch { await reply("❌ Échec de l'ajout (la personne a peut-être bloqué les ajouts)."); }
            return true;
        }
        case "promote": {
            if (!needAdmin() || !needBotAdmin()) return true;
            const targets = resolveTargets({ ...ctx, args });
            if (!targets.length) { await reply("⚠️ Mentionne la personne. Ex : `!promote @membre`"); return true; }
            try { await sock.groupParticipantsUpdate(chatId, targets, "promote"); await reply(`⬆️ Promu(s) admin : ${targets.map((t) => "@" + userPart(t)).join(" ")}`, { mentions: targets }); }
            catch { await reply("❌ Échec de la promotion."); }
            return true;
        }
        case "demote": {
            if (!needAdmin() || !needBotAdmin()) return true;
            const targets = resolveTargets({ ...ctx, args });
            if (!targets.length) { await reply("⚠️ Mentionne la personne. Ex : `!demote @membre`"); return true; }
            try { await sock.groupParticipantsUpdate(chatId, targets, "demote"); await reply(`⬇️ Rétrogradé(s) : ${targets.map((t) => "@" + userPart(t)).join(" ")}`, { mentions: targets }); }
            catch { await reply("❌ Échec de la rétrogradation."); }
            return true;
        }
        case "mute": {
            if (!needAdmin() || !needBotAdmin()) return true;
            try { await sock.groupSettingUpdate(chatId, "announcement"); await reply("🔇 Groupe fermé : seuls les admins peuvent écrire."); }
            catch { await reply("❌ Échec."); }
            return true;
        }
        case "unmute": {
            if (!needAdmin() || !needBotAdmin()) return true;
            try { await sock.groupSettingUpdate(chatId, "not_announcement"); await reply("🔊 Groupe rouvert : tout le monde peut écrire."); }
            catch { await reply("❌ Échec."); }
            return true;
        }
        case "lock": {
            if (!needAdmin() || !needBotAdmin()) return true;
            try { await sock.groupSettingUpdate(chatId, "locked"); await reply("🔒 Infos du groupe verrouillées (admins seulement)."); }
            catch { await reply("❌ Échec."); }
            return true;
        }
        case "unlock": {
            if (!needAdmin() || !needBotAdmin()) return true;
            try { await sock.groupSettingUpdate(chatId, "unlocked"); await reply("🔓 Infos du groupe déverrouillées."); }
            catch { await reply("❌ Échec."); }
            return true;
        }
        case "setname": {
            if (!needAdmin() || !needBotAdmin()) return true;
            if (!rawArg) { await reply("Usage : `!setname <nouveau nom>`"); return true; }
            try { await sock.groupUpdateSubject(chatId, rawArg); await reply(`🏷️ Nom du groupe changé en : *${rawArg}*`); }
            catch { await reply("❌ Échec."); }
            return true;
        }
        case "setdesc": {
            if (!needAdmin() || !needBotAdmin()) return true;
            if (!rawArg) { await reply("Usage : `!setdesc <description>`"); return true; }
            try { await sock.groupUpdateDescription(chatId, rawArg); await reply("📝 Description mise à jour."); }
            catch { await reply("❌ Échec."); }
            return true;
        }
        case "setppic": {
            if (!needAdmin() || !needBotAdmin()) return true;
            const q = contextInfo?.quotedMessage;
            const img = q?.imageMessage || ctx.msg.message?.imageMessage;
            if (!img) { await reply("⚠️ Réponds à une image (ou envoie-en une) avec `!setppic`."); return true; }
            try {
                const fake = ctx.msg.message?.imageMessage ? ctx.msg : { key: contextInfo, message: q };
                const buffer = await downloadMediaMessage(fake, "buffer", {});
                await sock.updateProfilePicture(chatId, buffer);
                await reply("🖼️ Photo du groupe mise à jour.");
            } catch { await reply("❌ Échec de la mise à jour de la photo."); }
            return true;
        }
        case "link":
        case "invite": {
            if (!needBotAdmin()) return true;
            try { const code = await sock.groupInviteCode(chatId); await reply(`🔗 Lien d'invitation :\nhttps://chat.whatsapp.com/${code}`); }
            catch { await reply("❌ Échec (je dois être admin)."); }
            return true;
        }
        case "revoke": {
            if (!needAdmin() || !needBotAdmin()) return true;
            try { const code = await sock.groupRevokeInvite(chatId); await reply(`♻️ Ancien lien révoqué. Nouveau :\nhttps://chat.whatsapp.com/${code}`); }
            catch { await reply("❌ Échec."); }
            return true;
        }
        case "del": {
            if (!needAdmin() || !needBotAdmin()) return true;
            if (!contextInfo?.stanzaId) { await reply("⚠️ Réponds au message à supprimer avec `!del`."); return true; }
            try {
                await sock.sendMessage(chatId, { delete: { remoteJid: chatId, fromMe: false, id: contextInfo.stanzaId, participant: contextInfo.participant } });
            } catch { await reply("❌ Échec de la suppression."); }
            return true;
        }

        // ---------- MENTIONS ----------
        case "tagall":
        case "everyone": {
            if (!needAdmin()) return true;
            if (!meta) { await reply("❓ Lecture impossible."); return true; }
            const ids = meta.participants.map((p) => p.id);
            const txt = (rawArg ? rawArg + "\n\n" : "📢 *Rassemblement !*\n\n") +
                ids.map((id) => `• @${userPart(id)}`).join("\n");
            await sock.sendMessage(chatId, { text: txt, mentions: ids });
            return true;
        }
        case "hidetag": {
            if (!needAdmin()) return true;
            if (!meta) { await reply("❓ Lecture impossible."); return true; }
            const ids = meta.participants.map((p) => p.id);
            await sock.sendMessage(chatId, { text: rawArg || "📢", mentions: ids });
            return true;
        }
        case "tagadmins": {
            if (!meta) { await reply("❓ Lecture impossible."); return true; }
            const admins = listAdmins(meta);
            await sock.sendMessage(chatId, { text: (rawArg ? rawArg + "\n\n" : "🛡️ *Appel aux admins*\n\n") + admins.map((a) => `• @${userPart(a)}`).join("\n"), mentions: admins });
            return true;
        }

        // ---------- RÉGLAGES (admin) ----------
        case "antilink":
        case "welcome":
        case "goodbye":
        case "antispam": {
            if (!needAdmin()) return true;
            const val = (args[0] || "").toLowerCase();
            if (val !== "on" && val !== "off") { await reply(`Usage : \`!${cmd} on\` ou \`!${cmd} off\``); return true; }
            await store.setSetting(chatId, cmd, val === "on");
            await reply(`${val === "on" ? "✅" : "🚫"} *${cmd}* ${val === "on" ? "activé" : "désactivé"}.`);
            return true;
        }
        case "setwelcome": {
            if (!needAdmin()) return true;
            await store.setSetting(chatId, "welcomeText", rawArg);
            await reply("✅ Message de bienvenue enregistré. (utilise {user} et {group})");
            return true;
        }
        case "setgoodbye": {
            if (!needAdmin()) return true;
            await store.setSetting(chatId, "goodbyeText", rawArg);
            await reply("✅ Message d'au revoir enregistré. (utilise {user} et {group})");
            return true;
        }
        case "setrules": {
            if (!needAdmin()) return true;
            await store.setSetting(chatId, "rules", rawArg);
            await reply("📜 Règles du groupe enregistrées.");
            return true;
        }

        // ---------- AVERTISSEMENTS (admin) ----------
        case "warn": {
            if (!needAdmin()) return true;
            const targets = resolveTargets({ ...ctx, args });
            if (!targets.length) { await reply("⚠️ Mentionne la personne. Ex : `!warn @membre`"); return true; }
            const t = targets[0];
            const n = await store.addWarn(chatId, userPart(t));
            if (n >= 3 && botAdmin) {
                try { await sock.groupParticipantsUpdate(chatId, [t], "remove"); await reply(`🔨 @${userPart(t)} atteint 3 avertissements → expulsé.`, { mentions: [t] }); await store.resetWarn(chatId, userPart(t)); }
                catch { await reply(`⚠️ @${userPart(t)} a 3 avertissements mais je n'ai pas pu l'expulser.`, { mentions: [t] }); }
            } else {
                await reply(`⚠️ Avertissement *${n}/3* pour @${userPart(t)}.`, { mentions: [t] });
            }
            return true;
        }
        case "warnings": {
            const targets = resolveTargets({ ...ctx, args });
            const t = targets[0] || senderJid;
            const n = await store.getWarn(chatId, userPart(t));
            await reply(`⚠️ @${userPart(t)} a *${n}/3* avertissement(s).`, { mentions: [t] });
            return true;
        }
        case "resetwarn": {
            if (!needAdmin()) return true;
            const targets = resolveTargets({ ...ctx, args });
            if (!targets.length) { await reply("⚠️ Mentionne la personne."); return true; }
            await store.resetWarn(chatId, userPart(targets[0]));
            await reply(`🕊️ Avertissements de @${userPart(targets[0])} remis à zéro.`, { mentions: targets });
            return true;
        }

        // ---------- POLL ----------
        case "poll": {
            // !poll "Question ?" opt1 | opt2 | opt3
            const m = rawArg.match(/["“](.+?)["”]\s*(.*)/);
            if (!m) { await reply('Usage : `!poll "Question ?" option1 | option2 | option3`'); return true; }
            const name = m[1];
            const values = m[2].split("|").map((v) => v.trim()).filter(Boolean);
            if (values.length < 2) { await reply("⚠️ Donne au moins 2 options séparées par `|`."); return true; }
            await sock.sendMessage(chatId, { poll: { name, values, selectableCount: 1 } });
            return true;
        }
    }
    return false;
}

function groupHelp() {
    return (
`╔═══════════════════════╗
   🛡️ *${BOT_NAME}* — Gestion de groupe
╚═══════════════════════╝

*Modération* (admin + bot admin)
• ${PREFIX}kick / ${PREFIX}ban @m — expulser
• ${PREFIX}add <num> — ajouter
• ${PREFIX}promote @m / ${PREFIX}demote @m
• ${PREFIX}mute / ${PREFIX}unmute — fermer/ouvrir
• ${PREFIX}lock / ${PREFIX}unlock — verrouiller les infos
• ${PREFIX}del — supprimer un message (en réponse)

*Groupe*
• ${PREFIX}setname <nom> / ${PREFIX}setdesc <desc>
• ${PREFIX}setppic — (en réponse à une image)
• ${PREFIX}link / ${PREFIX}revoke — lien d'invitation
• ${PREFIX}tagall / ${PREFIX}hidetag / ${PREFIX}tagadmins

*Réglages* (admin)
• ${PREFIX}antilink on/off
• ${PREFIX}welcome on/off · ${PREFIX}setwelcome <txt>
• ${PREFIX}goodbye on/off · ${PREFIX}setgoodbye <txt>
• ${PREFIX}antispam on/off
• ${PREFIX}setrules <txt> · ${PREFIX}rules

*Avertissements* (admin)
• ${PREFIX}warn @m · ${PREFIX}warnings @m · ${PREFIX}resetwarn @m
  (3 avertissements = expulsion auto)

*Infos*
• ${PREFIX}groupinfo · ${PREFIX}admins · ${PREFIX}membercount
• ${PREFIX}poll "Question ?" opt1 | opt2`
    );
}

module.exports = { handleGroupCommand, groupHelp, userPart };
