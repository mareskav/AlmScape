# AlmScape

[English](README.md) · [Čeština](README.cs.md) · [Deutsch](README.de.md) · [Español](README.es.md) · **Français** · [Polski](README.pl.md)

Un fond d’écran animé pour Windows : les Alpes, les Hautes Tatras et les collines de Bohême derrière les icônes du bureau, avec l’heure, la météo et la saison du moment.

![AlmScape: Zugspitze, Matterhorn, Fuji, Oirase, Kelingking, Portland Head, Kinderdijk, Watzmann](docs/images/demo.webp)

[Voir la vidéo de 20 s (MP4)](docs/images/almscape.mp4)

## Installation

1. Ouvrez [Releases](https://github.com/mareskav/AlmScape/releases/latest) et téléchargez `AlmScape-Setup-<version>-x64.exe` (la plupart des PC) ou `...-arm64.exe` (Snapdragon).
2. Lancez-le. L’installation ne concerne que votre compte et ne demande ni droits d’administrateur ni .NET.
3. AlmScape apparaît dans la zone de notification et, au premier démarrage, un court assistant demande ce qui te plaît, où tu es et s'il faut afficher la carte météo. Tu peux le relancer depuis l'onglet **Programme** des paramètres. Tu peux aussi y faire glisser la carte avec la souris.

Les fichiers ne sont pas signés ; Windows SmartScreen peut avertir au premier lancement (**Informations complémentaires → Exécuter quand même**).
La signature est en cours de mise en place : les fichiers publiés à ce jour ne sont pas signés: [Code signing policy](README.md#code-signing-policy).

Il faut Windows 11 (avec WebView2), x64 ou ARM64. Il n’existe pas de version Linux ou macOS.

## Guides

Tout se trouve dans la fenêtre **Paramètres…** du menu de l’icône. Les changements s’appliquent immédiatement. L’Eibsee est fourni avec le programme ; les autres fonds sont téléchargés depuis GitHub (1 à 2,5 Mo) quand vous les choisissez.

### Choisir l’arrière-plan

Dans **Arrière-plan**, choisissez un pays puis une image. Avec plusieurs écrans, choisissez d’abord l’écran ; chacun peut avoir le sien. Le menu de l’icône le permet aussi : **Arrière-plan → pays → lieu**. Si vous donnez une étoile à des fonds dans la fenêtre, le menu ne propose que ceux-là et celui affiché. **Changer d’arrière-plan**, au même endroit, passe au suivant chaque heure ou chaque jour.

### Indiquer votre position

Le Soleil, la Lune, les étoiles et la météo en dépendent. Dans **Position**, cherchez une localité, cliquez sur **Utiliser ma position** ou saisissez des coordonnées. Sur un portable qui voyage, activez **Continuer à suivre la position de cet ordinateur**.

### Heure, saison et météo

Dans **Heure et météo**, laissez tout en automatique ou choisissez vous-même. La **Source météo** s’y règle aussi.

- **Soleil et Lune sur chaque arrière-plan** les montre même là où le vrai ciel ne les montrerait pas.
- **Geler les lacs selon la température sur place** : désactivé, c’est la température chez vous qui compte ; activé, celle du lac de l’image. Sans météo en direct ou avec une saison choisie, la saison décide.
- **Brouillard et nuages selon la météo du lieu du fond d’écran** prend le brouillard et les nuages du lieu de l’image au lieu du vôtre.

### Carte des prévisions

Dans **Carte des prévisions**, choisissez le coin de l’écran, des heures ou des jours à venir, la taille et la transparence.

**Capteurs TMEP** (tmep.cz) : activez les mesures et ajoutez l’adresse de l’export JSON (pour la pression et le CO₂, avec `&extended=1` à la fin). Les adresses restent sur votre ordinateur.

### Performances et batterie

Dans **Qualité et effets**, baissez la qualité, coupez des effets ou choisissez la qualité basse sur batterie. L’image s’arrête quand des fenêtres couvrent le bureau, que la session est verrouillée ou l’écran éteint. L’effet **Brume** coupe aussi les lambeaux de nuages.

### Démarrage, mise à jour, désinstallation

Dans **Programme**, réglez le lancement avec Windows, la recherche de mises à jour et la langue. Une copie installée se met à jour toute seule (désactivable dans **Programme**) ; pour la version portable, quittez AlmScape et remplacez l’exe. Pour désinstaller, passez par **Applications installées** dans les Paramètres de Windows ; les réglages et le journal restent dans `%LOCALAPPDATA%\AlmScape`.

### En cas de problème

- **Pas de fond d’écran :** consultez le journal (**Programme → Journal**) et vérifiez que WebView2 Runtime est installé.
- **Météo sans données :** vérifiez la connexion et la source ; l’application réessaiera.
- **Disparu après une mise à jour de Windows :** AlmScape s’appuie sur un comportement non documenté de l’Explorateur ; essayez une version plus récente.

## Confidentialité et licence

Pour la météo, seule la position arrondie à 0,1° (environ 10 km) est envoyée. La recherche d’un lieu envoie le nom saisi, l’application cherche le nom de votre position et interroge GitHub une fois par jour au sujet d’une nouvelle version. Un fond choisi pour la première fois est téléchargé depuis GitHub. Aucun compte. Le code est sous licence MIT.

<a id="reports"></a>

### Rapports d’utilisation et d’erreurs

AlmScape demande une fois s’il peut envoyer des rapports. Sans votre accord, rien n’est recueilli ni envoyé pour eux,
et l’onglet **Programme** permet de les désactiver à tout moment.

- Une fois par jour, après dix minutes d’affichage : la version d’AlmScape, le type de processeur, la version de Windows
  et la langue ; la carte graphique, le nombre d’écrans et leur catégorie ; le fond, la qualité, le fonctionnement sur
  batterie, les images par seconde (visées et atteintes), la part du processeur, la mémoire et le temps par image ; et s’il s’agit du premier
  rapport du jour, de la semaine, du mois ou du tout premier.
- Après une panne : la version, le type de processeur et la version de Windows, la nature et le code de l’erreur, un
  court texte sans chemins, adresses ni noms, et les noms des méthodes d’AlmScape.

Il n’y a ni nom, ni position, ni identifiant de l’ordinateur : un rapport ne peut donc pas être retrouvé, montré ou
supprimé sur demande. **Afficher le dernier rapport**, dans l’onglet **Programme**, montre exactement ce qui a été
envoyé.

Les données servent à corriger les pannes et à voir quelles versions, cartes graphiques et quels fonds demandent du
travail. Le responsable en est l’auteur d’AlmScape : [almscape@mareska.xyz](mailto:almscape@mareska.xyz). Elles sont
traitées par Cloudflare (un Worker et une base de données, le code est dans [server/reports](server/reports)),
conservées 90 jours puis seulement sous forme de totaux mensuels. Les statistiques de trafic de Cloudflare enregistrent
l’adresse d’où vient une requête, et les sauvegardes de la base permettent de restaurer des lignes supprimées quelques
jours encore.

## Avancé et développeurs

En détail (en anglais) :

- [Toutes les options du fichier de réglages](README.md#settings-file)
- [Ce qui est envoyé, et où](README.md#requests)
- [Compiler depuis les sources](docs/BUILDING.md)
- [Licences des données et des modèles](THIRD-PARTY-NOTICES.md)
