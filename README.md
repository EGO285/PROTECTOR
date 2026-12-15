# Vortex — Bot WhatsApp de groupe, propulsé par Groq

Un produit de **STUDIO VORTEX**, créé par **EGO ATLAS**.

## Ce que fait le bot
- 👥 Répond **uniquement dans les groupes** — aucun message privé n'est traité
- 🏷️ Répond **uniquement quand on le tague (@)** — jamais spontanément
- 💬 Conversation naturelle, avec un **historique par groupe** (persisté sur Upstash Redis)
- 🌐 **Recherche web via Tavily** (l'IA décide seule quand chercher et cite ses sources)
- ⚔️ **Arbitre les duels de RP** : envoie-lui une image des règles en le taguant avec un mot comme "retiens ces règles", il les mémorise et s'en sert ensuite pour juger les combats
- 🖼️ Peut aussi juste répondre à une question sur n'importe quelle image, sans la mémoriser

---

## 1. Installation en local

```bash
npm install
cp .env.example .env
# édite .env et ajoute tes clés GROQ_API_KEY et TAVILY_API_KEY
npm start
```

Au démarrage, un lien s'affiche dans le terminal :
```
====================================
      📱 Vortex — MODE QR CODE
====================================
Ouvre cette URL pour scanner : http://localhost:3000/qr?token=abc123...
====================================
```
Ouvre ce lien dans un navigateur, puis scanne le QR affiché avec le téléphone du numéro **22361872227** : `WhatsApp > Paramètres > Appareils liés > Lier un appareil`.

_Pour repasser en pairing code (code à taper au lieu de scanner) : mets `USE_QR_CODE=false` dans `.env`._

---

## 2. Utilisation

### Chat normal
Dans un groupe où le bot est présent :
```
@Vortex quelle est la météo à Paris aujourd'hui ?
```
Il répond, cherche sur le web si besoin, et garde le fil de la conversation.

### Enregistrer des règles de RP
Envoie une image du règlement de combat, puis **réponds à cette image** en taguant le bot avec une consigne de mémorisation :
```
@Vortex retiens ces règles
```
Il analyse l'image, résume les règles, les garde en mémoire pour ce groupe, et confirme.

### Arbitrer un duel
Une fois les règles enregistrées, tague-le dans l'échange de combat :
```
@Vortex qui gagne cet échange entre Paul et Julie ?
```
Il applique les règles mémorisées pour trancher, en expliquant son raisonnement.

### Réinitialiser
- `@Vortex !reset` → efface l'historique de conversation du groupe
- `@Vortex !resetregles` → efface les règles de RP mémorisées du groupe

---

## 3. Pousser le projet sur GitHub sans se faire recaler

Le `.gitignore` fourni exclut déjà `.env`, `auth_info/` et `data/` — mais vérifie toujours avant de commiter :

```bash
git status                     # .env ne doit PAS apparaître dans la liste
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin <ton_url_github>
git push -u origin main
```

Si GitHub refuse le push en signalant un secret détecté, c'est que `.env` (ou une clé en dur) a été commité à un moment donné. Solution la plus simple sur un repo récent :
```bash
rm -rf .git
git init
git add .
git status    # vérifie que .env n'apparaît pas cette fois
git commit -m "Initial commit"
git branch -M main
git remote add origin <ton_url_github>
git push -u origin main --force
```

---

## 4. Déployer sur Render

1. **New +** → **Web Service** (⚠️ pas "Background Worker" cette fois : le mode QR a besoin d'une URL publique pour afficher l'image à scanner)
2. Connecte ton repo GitHub — Render détecte `render.yaml` automatiquement
3. Ajoute les variables **`GROQ_API_KEY`**, **`TAVILY_API_KEY`**, **`UPSTASH_REDIS_REST_URL`**, **`UPSTASH_REDIS_REST_TOKEN`** (onglet *Environment*, jamais dans le code)
4. Optionnel : fixe **`QR_SECRET`** à une chaîne aléatoire de ton choix pour avoir un lien de scan stable à chaque redéploiement (sinon il change à chaque fois)
5. Déploie, puis va dans l'onglet **Logs** :
   ```
   Ouvre cette URL pour scanner : https://ton-service.onrender.com/qr?token=abc123...
   ```
6. Ouvre ce lien sur **un ordinateur ou une tablette** (pas le téléphone qui va se connecter), et scanne le QR affiché avec le téléphone du numéro **22361872227**

⚠️ Ne partage jamais ce lien avec le token — n'importe qui l'ouvrant avant toi pourrait scanner à ta place et lier son propre téléphone au bot. Le QR expire après ~60 secondes et se régénère automatiquement (la page se rafraîchit toute seule) tant qu'il n'est pas scanné.

### ⚠️ Point important : pas de vrai "toujours actif" sur le plan gratuit
Render ne propose le type **Background Worker** (qui ne dort jamais) qu'à partir des plans payants. Sur le plan **gratuit**, seul le **Web Service** est disponible — et il se **met en veille après 15 minutes sans trafic HTTP entrant**, ce qui couperait la connexion WhatsApp en boucle.

Le bot inclut déjà un **keep-alive automatique** : toutes les 10 minutes, il s'auto-ping via sa propre URL publique pour ne jamais atteindre les 15 minutes d'inactivité. Ça fonctionne, mais pour plus de fiabilité (au cas où le processus serait ralenti un instant), tu peux ajouter en plus un moniteur externe gratuit comme **UptimeRobot** (https://uptimerobot.com/) qui ping `https://ton-service.onrender.com/health` toutes les 5 minutes — ceinture et bretelles.

Si tu veux une vraie disponibilité 24/7 sans ce genre de rustine, il faudra passer sur le plan payant Render (Starter, $7/mois) avec un Background Worker.

### Point important : la session WhatsApp reste locale
L'historique de conversation et les règles de RP mémorisées sont maintenant stockés sur **Upstash Redis** — ils **survivent aux redéploiements**, plus besoin de s'inquiéter pour ça.

Seule la **session WhatsApp** (`auth_info/`, le pairing) reste stockée localement sur le disque du serveur. Sur le plan **gratuit** Render (disque éphémère), ça veut dire qu'un redéploiement demandera un nouveau scan — mais ton historique et tes règles de RP, eux, seront toujours là.

---

## 5. Structure du projet

```
vortex-bot/
├── index.js                  # Connexion WhatsApp, filtrage groupe+mention, routage
├── src/
│   ├── config.js              # Variables de configuration
│   ├── redisClient.js         # Connexion Upstash Redis partagée
│   ├── aiClient.js            # Appels à l'API Groq (texte, vision) + recherche web Tavily
│   ├── history.js             # Historique de conversation par groupe (Redis)
│   └── reglesMemoire.js       # Mémoire persistante des règles de RP par groupe (Redis)
├── auth_info/                  # Session WhatsApp (créé automatiquement, local)
├── auth_info/                  # Session WhatsApp (créé automatiquement)
├── render.yaml
├── .env.example
└── package.json
```

## 6. Personnalisation rapide
- **Nom du bot** : `BOT_NAME` dans `.env`
- **Modèle IA (Groq)** : `GROQ_MODEL` (ex: `llama-3.3-70b-versatile`), et `GROQ_VISION_MODEL` pour l'analyse d'images RP
- **Désactiver la recherche web** : `WEB_SEARCH_ENABLED=false`
- **Ton/personnalité** : édite `buildSystemPrompt()` dans `src/aiClient.js`
