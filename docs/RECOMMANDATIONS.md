# GOLD MASTER AI — Recommandations (design, produit, sécurité)

Cette version livre une refonte visuelle, un marché en direct, un robot en compte démo
et plusieurs corrections serveur. Les recommandations ci-dessous sont classées par priorité.

## 1. À faire avant toute mise en production payante (critique)

1. **Ne jamais afficher de gains réels ou simulés comme une promesse.** Le robot est en
   *paper trading* : ses P&L sont calculés sur des prix, sans ordre envoyé à un courtier.
   Le tableau de bord le signale en permanence (badge « COMPTE DÉMO », avertissement).
   Conservez ces mentions ; elles protègent juridiquement le projet.
2. **Obtenir une vraie preuve de performance** : faire tourner l’EA sur un compte démo MT5
   pendant au moins 3 à 6 mois, publier des relevés vérifiables (ex. Myfxbook, relevé broker),
   et rester explicite sur le drawdown et les pertes.
3. **Régulation** : selon votre pays et celui de vos clients, vendre un logiciel de trading
   ou des signaux peut relever de réglementations (AMF, FCA, ESMA, CFTC…). Consultez un avocat
   avant de vendre à grande échelle.
4. **Paiements** : suivez le README (adresses vérifiées, contrat GRAM officiel, tests avec de
   petits montants). Le scanner est correct pour un démarrage, pas pour un volume important.
5. **Clés et secrets** : `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_API_KEY`, `FOREX_API_KEY` ne vont
   que dans les variables d’environnement Render, jamais dans le dépôt.

## 2. Données de marché

- Sans `FOREX_API_KEY`, le portail affiche des cours **simulés** (badge « SIMULATED »).
- Avec Twelve Data (clé gratuite pour le démarrage), le badge passe à « LIVE ».
- Vérifiez la limite de requêtes de votre fournisseur : le serveur met les cours en cache
  (`MARKET_CACHE_MS`, 15 s par défaut) pour rester dans le quota.
- Pour du temps réel tick-par-tick, passez à un flux WebSocket (Twelve Data, OANDA, Polygon).

## 3. Design (ce qui a été fait et ce qui reste)

Fait :
- Palette sombre « navy + or » : crédible pour la finance, moins « crypto flashy ».
- Hiérarchie claire : un seul appel à l’action principal par écran, le reste en secondaire.
- Cartes en verre légères, contrastes WCAG AA sur le texte principal, focus visibles.
- Chiffres tabulaires (`tabular-nums`) pour que les cours ne « sautent » pas.
- Mouvement discret, désactivé si l’utilisateur préfère moins d’animations.
- Responsive : 4 formules → 2 → 1 colonne ; tableaux scrollables sur mobile.
- Étapes de facture (Envoyer → Confirmer → Activer) pour réduire l’angoisse du paiement.
- Prix « ≈ $/mois » sous chaque formule pour rendre les durées comparables.

À faire (par ordre d’impact) :
1. Un vrai logo vectoriel et une charte (2 couleurs + 1 neutre) : le « GM » actuel est un placeholder.
2. Photos ou captures réelles du terminal MT5 et du tableau de bord (plus de confiance qu’une illustration).
3. Page FAQ dédiée (installation MT5, risques, remboursement, support).
4. Traductions professionnelles : les 12 langues sont fournies, mais les nouveaux textes sont
   en français et en anglais seulement. Faites relire les autres langues par un natif.
5. Accessibilité : tester au lecteur d’écran et au clavier, vérifier les contrastes sur le graphique.

## 4. Produit

- **Pages légales** : conditions générales, politique de remboursement, confidentialité,
  avertissement sur le risque. Les liens doivent être visibles dans le pied de page.
- **Envoi des codes par e-mail** : le code d’essai n’est aujourd’hui affiché qu’à l’écran.
  Ajoutez un service d’e-mail transactionnel (Resend, Postmark, Brevo) et une vérification
  d’adresse pour éviter les essais multiples avec des adresses jetables.
- **Tableau de bord client** : une page où l’abonné retrouve sa licence, son expiration et
  ses factures (protégée par un lien magique ou un code).
- **Robot en live réel** : seulement après validation de la section 1. Il faudra un
  connecteur courtier (MT5 EA déjà présent, ou API broker), une gestion des erreurs
  d’exécution, des limites de risque par compte et un journal d’audit.

## 5. Sécurité et fiabilité (déjà corrigé dans cette version)

- Activation de licence sécurisée : la licence est créée *avant* que la facture passe en « payée ».
  En cas de réessai, la licence existante est réutilisée au lieu de bloquer la facture.
- Un même hash de transaction ne peut activer qu’une seule facture.
- Le scanner ne se lance pas deux fois en parallèle (verrou).
- Comparaison de la clé admin à temps constant (`timingSafeEqual`).
- Limitation de débit sur la création de facture et d’essai.
- Les routes `/api/*` inconnues renvoient du JSON 404 au lieu de la page web.
- Le workflow GitHub `unpack-release.yml` a été retiré : il réécrivait le dépôt et poussait
  automatiquement sur `main`. Le CI de build (`build.yml`) est conservé.

## 6. Pistes de montée en charge

- Une adresse de dépôt unique par facture (ou un processeur de paiement) : aujourd’hui
  l’appariement se fait sur le montant exact, ce qui peut être ambigu sous forte charge.
- Remplacer le robot en mémoire par une table Supabase : aujourd’hui son historique
  repart à zéro à chaque redémarrage Render.
- Passer le rate limiter en mémoire à Redis si vous lancez plusieurs instances.
- Retirer les anciens ZIP (`GOLD_MASTER_AI_BILLING_PORTAL_*.zip`) du dépôt : ils dupliquent le code.
