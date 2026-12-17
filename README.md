# Family Game — démo

> Trois jeux photo en temps réel (Memory, puzzle et blind test), avec classement, chat et duels entre joueurs.

**[▶ Jouer à la démo](https://family-game-demo.netlify.app/)** · pas de compte à créer : choisissez un pseudo et c'est parti.
Pour tester le chat et les duels seul, ouvrez la démo dans **deux onglets** : chaque onglet est un joueur différent.

![Aperçu du Memory](docs/apercu-memory.gif)

## À l'origine

J'ai d'abord développé Family Game pour ma famille : nos photos, nos prénoms, nos records. Cette version est une démo publique de la même application. Les photos de famille sont remplacées par des animaux, et la connexion se fait de façon anonyme.

## Fonctionnalités

- **Memory** : 4 niveaux (de 8 à 30 paires), aperçu des cartes au départ, combos et paire bonus qui révèle une partie du plateau.
- **Puzzle** : de 9 à 36 pièces à glisser-déposer, à la souris comme au doigt, avec aimantation et échange de pièces.
- **Blind test** : une photo floue qui se dévoile en 15 secondes. Plus on répond vite, plus on marque de points.
- **Classements** par jeu et par niveau, avec record personnel.
- **Chat** global et privé en temps réel, avec la présence des joueurs (en ligne, absent).
- **Duels** en direct (on suit la partie de l'adversaire pendant qu'il joue) ou en différé, avec gestion de l'abandon.
- **Connexion anonyme** avec un pseudo, sans mot de passe.
- **Profil** : pseudo modifiable (2 à 20 caractères) et avatar à choisir parmi 8 photos d'animaux, ou à retirer.
- **Responsive** : jouable sur ordinateur et sur mobile.

| Memory | Puzzle | Blind test |
|---|---|---|
| ![Partie de Memory en cours, niveau Difficile, avec des paires trouvées et les cartes bonus](docs/memory.png) | ![Puzzle de 9 pièces en cours, avec des pièces posées sur le plateau et d'autres autour](docs/puzzle.png) | ![Blind test : photo floue d'un animal à reconnaître, avec le score et le champ de réponse](docs/blindtest.png) |
| **Chat et profil** | **Duel en direct** | **Classement** |
| ![Page de profil avec le choix de l'avatar et du pseudo, et une conversation privée ouverte dans le chat](docs/chat-profil.png) | ![Duel en direct : scores des deux joueurs et plateau de l'adversaire suivi pendant sa partie](docs/duel.png) | ![Classement du Memory au niveau Facile, avec le meilleur score de chaque joueur](docs/scores.png) |

## Stack technique

- **React** (Create React App)
- **Firebase** : Authentication (connexion anonyme) et Cloud Firestore (données en temps réel)
- **Règles de sécurité Firestore**, testées avec l'émulateur Firebase (26 tests)
- **Netlify** pour l'hébergement et le déploiement continu

## Ce qui m'a donné du fil à retordre

**Les pièces du puzzle.** Sur ordinateur, ça marchait vite. Sur téléphone, c'était une autre histoire : la pièce « lâchait » le doigt dès qu'on glissait un peu vite, et la page défilait en même temps. J'ai fini par tout réécrire avec les Pointer Events, un seul code pour la souris et le doigt, en « capturant » le pointeur pour ne plus perdre la pièce en route. Il a aussi fallu régler l'aimantation : à quelle distance une pièce se colle à son emplacement, et quoi faire si l'emplacement est déjà pris (les deux pièces s'échangent).

**Les duels.** Deux joueurs, deux écrans, une seule partie à arbitrer : c'est là que j'ai trouvé le plus de bugs. Un duel qui renvoyait au choix de la difficulté alors qu'elle était déjà choisie, un abandon enregistré au nom du mauvais joueur parce que le nettoyage de React se déclenchait aussi chez celui qui avait fini normalement… Au final, avant d'écrire quoi que ce soit, l'application relit l'état du duel dans Firestore, et j'ai séparé clairement les duels en direct et les duels en différé.

**Le mode observateur.** C'est la partie dont je suis le plus content, et celle qui m'a pris le plus de temps. Au départ, on ne voyait le score de l'adversaire qu'à la fin de sa partie, donc le mode « observer » ne servait à rien. Maintenant, chaque joueur publie l'état de son plateau à chaque paire trouvée, et l'autre voit sa partie avancer en direct, carte par carte. Tout l'enjeu était d'envoyer assez d'infos pour que ce soit vivant, sans écrire dans la base à chaque milliseconde.

**Trouver les idées.** Le code n'était pas toujours le plus dur. Il fallait aussi trouver ce qui donnerait envie à toute la famille de revenir jouer : la paire bonus qui dévoile une partie du plateau, les combos, les duels, le classement par niveau. Beaucoup d'idées sont venues en faisant tester l'appli à mes proches et en regardant où ils bloquaient ou s'ennuyaient.

## Lancer le projet en local

Prérequis : [Node.js](https://nodejs.org) (version LTS) et un projet Firebase gratuit.

1. Clonez le dépôt et installez les dépendances :
   ```bash
   git clone https://github.com/marcel-lavergne/family-game-demo.git
   cd family-game-demo
   npm install
   ```
2. Dans la console Firebase : activez **Authentication → Anonyme**, créez une base **Firestore**, puis ajoutez une application Web.
3. Copiez `.env.example` en `.env.local` et remplissez-le avec la configuration de votre application Firebase.
4. Déployez les règles de sécurité :
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase deploy --only firestore:rules --project VOTRE_PROJET
   ```
5. Lancez l'application :
   ```bash
   npm start
   ```

### Tester les règles de sécurité

Les tests utilisent l'émulateur Firestore (Java 21 et la CLI Firebase sont nécessaires) :

```bash
cd rules-tests
npm install
npm test
```

## Crédits et licence

- Photos d'animaux : [Unsplash](https://unsplash.com), voir [CREDITS.md](CREDITS.md).
- Code sous licence [MIT](LICENSE).
- Développé avec l'assistance de Claude Code (Anthropic). Architecture, choix techniques, tests et relecture par moi.
