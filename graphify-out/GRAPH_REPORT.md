# Graph Report - Alchimie  (2026-08-15)

## Corpus Check
- 126 files · ~59,727 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 824 nodes · 1306 edges · 52 communities (49 shown, 3 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 106 edges (avg confidence: 0.54)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Sticker Mentions Email
- Private Messaging Realtime
- Forum Topics Realtime
- Authentication Accounts Profiles
- Express Application Wiring
- Runtime Dependencies Scripts
- Content Sanitization Security
- Request Security Shield
- Secure Image Uploads
- Notifications Points Ranks
- Administration Security Console
- Legacy Release Checks
- Production Security Checks
- Rich Text Editor
- SQLite Session Storage
- Version 1.2 HTTP Tests
- Database Schema Encryption
- Demo Content Seeding
- Secure VPS Deployment
- HTTP Security Tests
- Moderation Access Control
- Sensitive Data Encryption
- Community Public Pages
- Performance Audit
- Core Forum Bootstrap
- Online Presence
- Forum Bootstrap HTTP Tests
- Authentication Middleware
- Moderation Rules Logging
- Public HTTP Audit
- Database Migration Tests
- Security Audit References
- Security Model Operations
- User Suggestions API
- Pagination Tests
- Version 1.1 Features
- Responsive Moderation Release
- Media Viewer
- Product Overview Backups
- SQLite Backup Script
- Service Status
- Seed Command
- Forum Consolidation
- Seed Tests
- Default Avatar

## God Nodes (most connected - your core abstractions)
1. `logSecurityEvent()` - 20 edges
2. `Securite d Alchimie` - 15 edges
3. `scripts` - 14 edges
4. `linkedMediaMarkup()` - 13 edges
5. `SQLiteSessionStore` - 12 edges
6. `canAccessBlackTopics()` - 11 edges
7. `requireAuth()` - 10 edges
8. `hasModerationAccess()` - 10 edges
9. `Dossier audit securite et performance` - 10 edges
10. `formatPostBody()` - 9 edges

## Surprising Connections (you probably didn't know these)
- `Validation des photos de profil` --semantically_similar_to--> `Traitement securise uploads`  [INFERRED] [semantically similar]
  CHANGELOG.md → SECURITY.md
- `Roles du forum` --semantically_similar_to--> `Controle acces roles et messages prives`  [INFERRED] [semantically similar]
  README.md → SECURITY.md
- `Cloisonnement systemd` --semantically_similar_to--> `Durcissement VPS`  [INFERRED] [semantically similar]
  README.md → SECURITY.md
- `Controles avant ouverture` --semantically_similar_to--> `Controles reproductibles`  [INFERRED] [semantically similar]
  README.md → SECURITY-AUDIT.md
- `Pipeline upload securise` --semantically_similar_to--> `Traitement securise uploads`  [INFERRED] [semantically similar]
  SECURITY-AUDIT.md → SECURITY.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Defense en profondeur web** — security_protection_des_sessions, security_defenses_des_entrees_web, security_controle_acces_roles_et_messages_prives, security_traitement_securise_uploads, security_bot_shield_et_limites_sse [EXTRACTED 1.00]
- **Assurance avant mise en production** — readme_controles_avant_ouverture, security_audit_controles_reproductibles, security_regles_mise_en_production, deploy_docker_compose_alchimie_healthcheck_etat_du_service [INFERRED 0.85]

## Communities (52 total, 3 thin omitted)

### Community 0 - "Sticker Mentions Email"
Cohesion: 0.06
Nodes (41): db, express, { MODERATION_ROLES, logModeration }, {

  normalizeStickerText, parseStickerTags, searchableStickerText,

}, rateLimit, { requireAuth, requireRole }, { requireModerationAccess }, router (+33 more)

### Community 1 - "Private Messaging Realtime"
Cohesion: 0.05
Nodes (32): { getUnreadPrivateCount, ensurePrivateCsrfToken }, loadPrivateMessages(), { needsPageChrome }, { assertActiveStickerUsage, recordStickerUsage }, { claimPrivateUploads }, { cleanBody }, db, express (+24 more)

### Community 2 - "Forum Topics Realtime"
Cohesion: 0.06
Nodes (40): { assertActiveStickerUsage, recordStickerUsage }, canViewBlackTopics(), canViewThread(), { cleanBody }, db, decorateThreadReadState(), express, { formatBio, youtubeEmbedUrl } (+32 more)

### Community 3 - "Authentication Accounts Profiles"
Cohesion: 0.06
Nodes (41): { canUseGifAvatar, isGifAvatar }, { cleanBody }, db, { establishAuthenticatedSession }, express, { normalizeHttpsUrl, youtubeEmbedUrl }, passwordChangeLimiter, { passwordValidationError, hashPassword, verifyPassword } (+33 more)

### Community 4 - "Express Application Wiring"
Cohesion: 0.04
Nodes (43): accountRoutes, adminRoutes, app, authRoutes, botShield, cachedWebmasters, communityRoutes, crypto (+35 more)

### Community 5 - "Runtime Dependencies Scripts"
Cohesion: 0.05
Nodes (41): bcryptjs, better-sqlite3, dotenv, ejs, express, express-rate-limit, express-session, helmet (+33 more)

### Community 6 - "Content Sanitization Security"
Cohesion: 0.11
Nodes (31): assert, botShieldModule, { cleanBody, formatPostBody, formatPrivateMessageBody }, crypto, { formatBio }, fs, { inspectContainer }, os (+23 more)

### Community 7 - "Request Security Shield"
Cohesion: 0.09
Nodes (30): botShield, classifySuspiciousPath(), createBotShield(), FLOOD_EXEMPT_PREFIXES, integerSetting(), { logSecurityEvent, sourceFingerprint }, normalizedPath(), safeDisplayedPath() (+22 more)

### Community 8 - "Secure Image Uploads"
Cohesion: 0.07
Nodes (28): acquireUploadSlot(), activeUploadsByUser, AVATAR_CROP_POSITIONS, { canUseGifAvatar }, crypto, db, express, fs (+20 more)

### Community 9 - "Notifications Points Ranks"
Cohesion: 0.11
Nodes (28): { listNotifications, unreadNotificationCount }, loadNotifications(), { needsPageChrome }, { canAccessBlackTopics }, db, express, { listNotifications, unreadNotificationCount }, notificationDestination() (+20 more)

### Community 10 - "Administration Security Console"
Cohesion: 0.07
Nodes (25): getModerationPasswordHash(), botShield, db, { encryptionEnabled, lookupHash, revealEmail }, { establishAuthenticatedSession, saveSession }, express, fs, {

  getModerationPasswordHash,

  hasModerationAccess,

  unlockModerationAccess,

  clearModerationAccess,

  requireModerationAccess,

} (+17 more)

### Community 11 - "Legacy Release Checks"
Cohesion: 0.11
Nodes (23): admin, assert, bootstrapDb, csrfFrom(), Database, dbPath, existingForum, formBody() (+15 more)

### Community 12 - "Production Security Checks"
Cohesion: 0.13
Nodes (17): audit, auditArguments, environmentFile, fail(), failures, fs, os, pass() (+9 more)

### Community 13 - "Rich Text Editor"
Cohesion: 0.20
Nodes (16): applyColor(), closeColorPicker(), closeRisiBankPicker(), ensureRisiBankPicker(), escapeHtml(), insertEmoji(), insertSticker(), normalizedNoelshackUrl() (+8 more)

### Community 14 - "SQLite Session Storage"
Cohesion: 0.18
Nodes (6): asyncCallback(), Database, fs, path, session, SQLiteSessionStore

### Community 15 - "Version 1.2 HTTP Tests"
Cohesion: 0.12
Nodes (14): assert, crypto, csrfFrom(), Database, fs, { hashPasswordSync }, login(), net (+6 more)

### Community 16 - "Database Schema Encryption"
Cohesion: 0.12
Nodes (14): coreStructure, Database, db, {

  encryptionEnabled, protectEmail, revealEmail, protectPrivateMessage,

}, { ensureCoreStructure }, fs, { hashPasswordSync, passwordValidationError, verifyPasswordSync }, { isPlaceholder } (+6 more)

### Community 17 - "Demo Content Seeding"
Cohesion: 0.14
Nodes (12): categories, crypto, db, demoUsers, ensureUser(), forums, { hashPasswordSync }, insertTopic (+4 more)

### Community 18 - "Secure VPS Deployment"
Cohesion: 0.17
Nodes (15): app, bridge, Durcissement app, Durcissement bridge, Environnement Alchimie, Healthcheck etat du service, Relais TCP 3011 vers 3010, reseau_commun (+7 more)

### Community 19 - "HTTP Security Tests"
Cohesion: 0.13
Nodes (10): assert, fs, net, { once }, os, path, projectRoot, sharp (+2 more)

### Community 20 - "Moderation Access Control"
Cohesion: 0.20
Nodes (11): ACCESS_DURATION_MS, clearModerationAccess(), db, hasModerationAccess(), loadModerationAccess(), { logSecurityEvent }, { MODERATION_ROLES }, requireModerationAccess() (+3 more)

### Community 21 - "Sensitive Data Encryption"
Cohesion: 0.29
Nodes (11): getFilteredUsers(), configuredKey(), crypto, encryptionEnabled(), lookupHash(), open(), protectEmail(), protectPrivateMessage() (+3 more)

### Community 22 - "Community Public Pages"
Cohesion: 0.17
Nodes (8): { canAccessBlackTopics }, db, express, { getServiceStatus }, { hasModerationAccess }, { moderationActionLabel, formatModerationDetails }, { requireAuth }, router

### Community 23 - "Performance Audit"
Cohesion: 0.17
Nodes (9): checks, db, failures, fs, os, p95BudgetMs, path, { performance } (+1 more)

### Community 24 - "Core Forum Bootstrap"
Cohesion: 0.24
Nodes (8): DEFAULT_CATEGORY, DEFAULT_FORUM, ensureCoreStructure(), getPrimaryForum(), assert, Database, { ensureCoreStructure, getPrimaryForum }, test

### Community 25 - "Online Presence"
Cohesion: 0.24
Nodes (9): express, { getUnreadPrivateCount }, router, { touchPresence }, db, getOnlineCount(), prunePresence(), removePresence() (+1 more)

### Community 26 - "Forum Bootstrap HTTP Tests"
Cohesion: 0.18
Nodes (7): assert, net, { once }, path, projectRoot, { spawn }, test

### Community 27 - "Authentication Middleware"
Cohesion: 0.24
Nodes (9): AUTH_SESSION_MAX_MS, db, { getActiveSanction, hasSanctionHistory }, loadUser(), { logSecurityEvent }, requireRole(), { revealEmail }, getActiveSanction() (+1 more)

### Community 28 - "Moderation Rules Logging"
Cohesion: 0.20
Nodes (9): getActiveSanctions(), ADMIN_ROLES, canModerateTarget(), db, formatModerationDetails(), logModeration(), MODERATION_ACTION_LABELS, MODERATION_ROLE_LABELS (+1 more)

### Community 29 - "Public HTTP Audit"
Cohesion: 0.24
Nodes (9): baseUrl, fail(), failures, p95BudgetMs, pass(), paths, { performance }, samples (+1 more)

### Community 30 - "Database Migration Tests"
Cohesion: 0.20
Nodes (8): assert, Database, fs, os, path, projectRoot, { spawnSync }, test

### Community 31 - "Security Audit References"
Cohesion: 0.22
Nodes (9): ANSSI Recommandations TLS, Budget performance p95, Dossier audit securite et performance, Matrice de controles ASVS, OWASP ASVS 5.0.0 niveau 2, OWASP Node.js Security Cheat Sheet, Test intrusion independant, Verifications externes (+1 more)

### Community 32 - "Security Model Operations"
Cohesion: 0.22
Nodes (9): Bot Shield et limites SSE, Frontieres de confiance, Journalisation respectueuse vie privee, Prevention SSRF et clickjacking, Protection des sessions, Regles mise en production, Reponse a incident, Risques residuels (+1 more)

### Community 33 - "User Suggestions API"
Cohesion: 0.25
Nodes (7): requireAuth(), db, express, rateLimit, { requireAuth }, router, suggestionsLimiter

### Community 34 - "Pagination Tests"
Cohesion: 0.25
Nodes (5): assert, ejs, paginationTemplate, path, test

### Community 35 - "Version 1.1 Features"
Cohesion: 0.33
Nodes (6): Historique des versions, Interactions topics et mobile, Validation des photos de profil, Version 1.1.0, Pipeline upload securise, Traitement securise uploads

### Community 36 - "Responsive Moderation Release"
Cohesion: 0.33
Nodes (6): Journalisation publique des editions, Ressources statiques versionnees, Source unique pour le responsive, Version 1.1.1, Roles du forum, Controle acces roles et messages prives

### Community 37 - "Media Viewer"
Cohesion: 0.53
Nodes (5): closeViewer(), enhanceImage(), enhanceImages(), ensureViewer(), openViewer()

### Community 38 - "Product Overview Backups"
Cohesion: 0.33
Nodes (6): Alchimie, Comptes valides par email, Pile Node Express EJS SQLite, Politique des medias de profil, Sauvegardes coherentes et chiffrees, Chiffrement donnees sensibles

### Community 39 - "SQLite Backup Script"
Cohesion: 0.33
Nodes (4): crypto, Database, fs, path

### Community 40 - "Service Status"
Cohesion: 0.47
Nodes (5): db, getServiceStatus(), getSetting(), STATUS_LABELS, updateServiceStatus()

### Community 41 - "Seed Command"
Cohesion: 0.40
Nodes (4): db, layout, result, seed

## Knowledge Gaps
- **427 isolated node(s):** `db`, `consolidate`, `DEFAULT_CATEGORY`, `DEFAULT_FORUM`, `fs` (+422 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What connects `db`, `consolidate`, `DEFAULT_CATEGORY` to the rest of the system?**
  _432 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Sticker Mentions Email` be split into smaller, more focused modules?**
  _Cohesion score 0.0636734693877551 - nodes in this community are weakly interconnected._
- **Should `Private Messaging Realtime` be split into smaller, more focused modules?**
  _Cohesion score 0.04931972789115646 - nodes in this community are weakly interconnected._
- **Should `Forum Topics Realtime` be split into smaller, more focused modules?**
  _Cohesion score 0.055272108843537414 - nodes in this community are weakly interconnected._
- **Should `Authentication Accounts Profiles` be split into smaller, more focused modules?**
  _Cohesion score 0.05893719806763285 - nodes in this community are weakly interconnected._
- **Should `Express Application Wiring` be split into smaller, more focused modules?**
  _Cohesion score 0.043478260869565216 - nodes in this community are weakly interconnected._
- **Should `Runtime Dependencies Scripts` be split into smaller, more focused modules?**
  _Cohesion score 0.047619047619047616 - nodes in this community are weakly interconnected._
