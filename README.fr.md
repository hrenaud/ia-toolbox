# IA Toolbox

[English](README.md) · **Français**

Une application de bureau qui convertit des documents en Markdown et anonymise les informations
personnelles qu'ils contiennent. Tout le traitement se fait sur votre ordinateur : le contenu des
documents n'est jamais envoyé à un service distant.

## Télécharger

Ces liens donnent toujours la dernière version :

| Ordinateur                              | Téléchargement                                                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Mac avec puce Apple (M1 ou plus récent) | [IA-Toolbox-Mac-Apple.dmg](https://github.com/hrenaud/ia-toolbox/releases/latest/download/IA-Toolbox-Mac-Apple.dmg)   |
| Mac avec puce Intel                     | [IA-Toolbox-Mac-Intel.dmg](https://github.com/hrenaud/ia-toolbox/releases/latest/download/IA-Toolbox-Mac-Intel.dmg)   |
| Windows                                 | [IA-Toolbox-Windows.exe](https://github.com/hrenaud/ia-toolbox/releases/latest/download/IA-Toolbox-Windows.exe)       |
| Linux                                   | [IA-Toolbox-Linux.AppImage](https://github.com/hrenaud/ia-toolbox/releases/latest/download/IA-Toolbox-Linux.AppImage) |

Pour connaître la puce de votre Mac, ouvrez le menu Pomme → **À propos de ce Mac**. Une fois
installée, l'application se met à jour depuis **Paramètres → Mises à jour**. La
[page des versions](https://github.com/hrenaud/ia-toolbox/releases) contient aussi les fichiers
utilisés par les mises à jour, l'installateur MSI pour Windows et les paquets DEB et RPM pour Linux.

## Guide d'utilisation

L'application contient un guide d'utilisation, en français et en anglais : ouvrez **Guide
d’utilisation** sous **Aide** dans la liste de gauche. Il présente chaque outil (conversion,
reconnaissance de texte, anonymisation, restauration, paramètres et mises à jour), explique pourquoi
le Markdown consomme moins de jetons d'IA que les fichiers d'origine, et pourquoi anonymiser ses
documents avant de les confier à une IA en ligne compte au regard du RGPD (pseudonymisation ou
anonymisation, transferts hors de l'UE) et de la souveraineté des données (CLOUD Act, section 702
du FISA). Le guide précise qu'il ne constitue pas un conseil juridique.

## Formats pris en charge

Les formats suivants peuvent être convertis en Markdown :

- `.txt`, `.text` — Texte
- `.md`, `.markdown` — Markdown
- `.csv` — CSV
- `.html` — HTML
- `.json` — JSON
- `.jsonl` — JSON Lines
- `.epub` — EPUB
- `.docx` — Document Word
- `.xlsx` — Classeur Excel
- `.xls` — Excel 97-2003
- `.pptx` — PowerPoint
- `.pdf` — PDF
- `.ipynb` — Notebook Jupyter
- `.zip` — Archive ZIP
- `.png`, `.jpg`, `.jpeg` — Image (uniquement avec la reconnaissance de texte activée, voir plus bas)

**Les formats OpenDocument, dont `.odt` (ODT), ne sont pas pris en charge.**

**Un document qui demande un mot de passe à l'ouverture ne peut pas être converti.** Un fichier PDF,
Word, Excel ou PowerPoint chiffré par un mot de passe d'ouverture est signalé comme protégé : retirez
la protection dans l'application d'origine et enregistrez une copie.

Un document simplement verrouillé contre la modification (la « protection de la structure du
classeur » d'Excel, la « restriction de modification » de Word) n'est pas chiffré et se convertit
normalement. Les anciens classeurs `.xls` font exception : s'ils sont protégés, ils sont seulement
signalés comme illisibles.

Dans tous les cas, le fichier d'origine n'est pas modifié et le reste du lot continue.

### Reconnaissance de texte (OCR)

La reconnaissance de texte est désactivée par défaut. Sans elle, les images ne peuvent pas être
converties et le texte d'une page numérisée n'est pas lu. Pour l'activer, ouvrez **Paramètres** et
choisissez l'un des deux modes sous **Reconnaissance de texte**.

**Modèle intégré (téléchargé une fois).** L'application télécharge
[GLM-OCR](https://huggingface.co/zai-org/GLM-OCR) 0.9B (licence MIT) et le moteur
[llama.cpp](https://github.com/ggml-org/llama.cpp) (licence MIT) quand vous cliquez sur
**Télécharger le modèle**. La taille et la configuration minimale s'affichent d'abord :

- environ 1,5 Go à télécharger, conservés dans le dossier de données de l'application ;
- au moins 4 Go de mémoire vive ;
- macOS (puce Apple ou Intel) ou Windows 64 bits.

Chaque fichier est figé sur une version précise et vérifié par sa somme de contrôle SHA-256 avant
utilisation. Le téléchargement peut être annulé ; les fichiers déjà vérifiés sont gardés pour la
tentative suivante. Ensuite, la reconnaissance fonctionne hors ligne : le moteur ne démarre sur cet
ordinateur que lorsqu'un document contient une image, n'écoute que sur `127.0.0.1` et s'arrête à la
fin de la conversion. **Supprimer le modèle** efface tous les fichiers téléchargés.

**Serveur de vision sur cet ordinateur.** L'application envoie les images à un modèle de vision que
vous faites tourner vous-même **sur cet ordinateur**, via n'importe quel serveur compatible avec
l'API de chat d'OpenAI — par exemple [Ollama](https://ollama.com) (`http://localhost:11434/v1`) ou
[LM Studio](https://lmstudio.ai) (`http://localhost:1234/v1`). Choisissez un modèle capable de lire
des images. Si votre serveur demande une clé d'API, saisissez-la dans **Clé d'API**. L'application la
garde dans ses paramètres sur cet ordinateur et ne l'envoie qu'au serveur local.

- **Vos documents restent sur cet ordinateur.** Seules les adresses `localhost`, `127.0.0.1` et `::1`
  sont acceptées, et les réglages de proxy du système sont ignorés : une image n'est jamais envoyée
  sur le réseau.
- Les images des fichiers PDF, Word, PowerPoint et Excel sont lues aussi, ainsi que les pages PDF
  numérisées.
- Si certaines images n'ont pas pu être lues, la conversion se termine quand même et le signale ;
  un fichier image qui n'a pas pu être lu du tout est signalé comme une erreur.

La reconnaissance de texte utilise [markitdown-ocr](https://pypi.org/project/markitdown-ocr/), qui
dépend de [PyMuPDF](https://pymupdf.readthedocs.io/), distribué sous licence **GNU AGPL-3.0**.

## Anonymisation

L'anonymiseur repère les informations personnelles d'un document et en écrit une **copie** anonymisée
dans le même format. Le fichier d'origine n'est jamais modifié.

### Formats qui peuvent être anonymisés

Réécrire un document à l'identique est une autre capacité que le convertir en Markdown, d'où une
liste plus courte :

- `.txt`, `.text` — Texte
- `.md`, `.markdown` — Markdown
- `.csv`, `.tsv` — CSV, TSV
- `.json`, `.jsonl` — JSON, JSON Lines
- `.xml` — XML
- `.html`, `.htm` — HTML
- `.docx` — Document Word
- `.xlsx` — Classeur Excel
- `.pptx` — PowerPoint

**Les formats OpenDocument, dont `.odt` (ODT), ne sont pas pris en charge.**

**Un PDF ne peut pas être anonymisé.** Réécrire son texte oblige à reconstruire le fichier, ce qui
fait perdre la mise en page. Convertissez d'abord le PDF en Markdown, puis anonymisez le fichier
Markdown.

Les pages numérisées et les images ne sont pas lues : le texte d'une image demande l'OCR, que
l'anonymisation n'utilise pas dans cette version.

### Comment se passe la vérification

1. **Choisissez les documents et un dossier de sortie.** Les fichiers dans un format non pris en
   charge sont listés et ignorés, jamais écartés en silence.
2. **Recherchez les informations personnelles.** Chaque document est lu et ce qui a été trouvé est
   listé, une ligne par valeur : la valeur, quelques mots du document autour de sa première
   apparition, son emplacement et son nombre d'apparitions. La langue dans laquelle les noms ont été
   lus est affichée au-dessus de la liste et peut être corrigée, ce qui relit le document. Une
   colonne d'un fichier CSV ou TSV forme une seule ligne, nommée d'après son en-tête, qui montre la
   première de ses valeurs.
3. **Choisissez ce qu'il faut remplacer.** Chaque ligne propose un type — nom de personne,
   organisation, lieu, adresse e-mail, numéro de téléphone, IBAN, numéro de carte bancaire, numéro
   de sécurité sociale français, date — dans un menu modifiable : votre réponse s'applique à toutes
   les apparitions de cette valeur, ou à toutes les cellules de la colonne. Cochez ensuite les
   lignes à remplacer. Rien n'est coché au départ, et rien n'est écrit avant votre confirmation. Le
   texte que le format ne peut pas réécrire sans abîmer le document est affiché pour information,
   sans choix possible.
4. **Confirmez.** Choisissez entre une étiquette (`[PERSONNE 1]`) ou des caractères de masquage
   (`●●●●●`), puis créez la copie. Chaque document réussit ou échoue indépendamment : un échec
   n'arrête pas les autres.

Le document est relu au moment d'écrire la copie. Un document modifié pendant la vérification est
signalé comme modifié plutôt que réécrit aux mauvais endroits.

### Ce qui n'est pas réécrit

Certains contenus sont lus, ou signalés, mais volontairement laissés tels quels. L'application le
précise pour chaque document :

- Le balisage lui-même, en Markdown, HTML, XML et JSON : marques de titre, mise en emphase, puces,
  barres de tableau, balises HTML brutes, ainsi que les délimiteurs d'un bloc de code ou d'un
  commentaire, ne sont jamais analysés ni remplacés. Leur contenu, si : le corps d'un bloc de code,
  d'un code en ligne et d'un commentaire HTML est lu et réécrit comme le reste du texte, car une
  adresse dans un extrait de code ou un nom dans une note de relecture sont précisément ce que
  l'anonymisation doit retirer. En HTML, le contenu de `<script>` et `<style>` fait exception et est
  signalé comme non analysé.
- Les valeurs stockées dans les attributs des balises XML.
- Les modifications suivies dans Word : le texte supprimé et inséré reste, donc accepter les
  révisions plus tard peut faire revenir des informations personnelles.
- Les propriétés du document, comme le nom de l'auteur.
- Le texte partagé entre cellules dans Excel : le remplacer modifie toutes les cellules qui
  l'utilisent.

### Ce qu'il faut attendre du détecteur

L'écran de vérification existe parce que le détecteur n'est pas exact. Il pèche plutôt par excès :
sur un compte rendu de réunion en français, attendez-vous à quelques mots ordinaires pris pour des
noms — un titre de section, le mot qui suit deux-points — en plus de tout ce qui est réellement une
information personnelle. Décocher une ligne coûte un clic ; une valeur jamais signalée est une
valeur qui reste dans la copie. L'équilibre est donc réglé volontairement dans ce sens. Lisez la
liste avant de confirmer.

Trois choses rendent cette liste lisible. Une valeur forme une seule ligne, quel que soit son nombre
d'apparitions et le type deviné : chaque apparition d'un nom reçoit de toute façon le même
pseudonyme, donc demander pour chacune reviendrait à poser la même question. Le type est une
proposition dans un menu plutôt qu'un verdict, car le détecteur se trompe et c'est vous qui savez
si un nom désigne une personne ou une entreprise. Enfin, la forme sur laquelle le détecteur se
trompe le plus — un mot seul avec majuscule en début de ligne ou de titre — est rangée sous
l'intitulé **Moins probables** en bas de liste plutôt qu'écartée, car un nom d'un seul mot dans une
cellule de tableau a exactement la même allure. Sur le compte rendu de réunion d'exemple, cela
transforme quarante-trois détections en trente-trois questions, dont deux douteuses regroupées à la
fin.

**Une colonne de tableau est typée d'un bloc.** Dans un fichier CSV ou TSV, quand la plupart des
cellules d'une colonne contiennent des informations personnelles, la colonne reçoit un seul type et
toutes ses cellules sont remplacées, y compris celles que le détecteur n'avait pas repérées. Ce
n'est pas une facilité : un modèle qui trouve un nom dans six cellules d'une colonne et manque la
septième laisse ce septième nom dans la copie sans jamais le proposer à la vérification, et
personne ne peut décocher une ligne qui n'a jamais été affichée. La liste devient aussi bien plus
courte : sur l'annuaire d'adhérents d'exemple, cinquante-deux détections deviennent douze questions,
dont neuf colonnes entières. Deux conditions sont nécessaires pour typer une colonne ainsi : ses
cellules doivent être surtout des informations personnelles plutôt que des phrases qui en
mentionnent, et la plupart doivent en contenir. Une colonne de commentaires libres reste une liste
de valeurs séparées. Si une colonne est mal typée, le menu de sa ligne retype toutes ses cellules
d'un coup ; la ligne montre ses premières valeurs pour que vous voyiez ce qui sera remplacé. Les
colonnes d'un classeur Excel ne sont **pas encore** typées ainsi : leur texte est stocké dans une
table de chaînes partagées sans notion de grille, donc une colonne ne peut pas y être reconnue.

Les noms sont lus une ligne à la fois, pas sur le document entier. Un document n'est pas un texte
suivi : un titre, un paragraphe et une ligne de tableau ne sont pas séparés par un point, et un
modèle qui reçoit tout d'un coup lit une seule phrase interminable — il y perd des noms au milieu et
prend les titres pour des personnes.

Un nom que le modèle a arrêté à mi-chemin est complété. Il repère parfois le prénom et oublie le
nom de famille, et un demi-nom est une fuite : le reste est resté dans la copie sans jamais être
proposé à la vérification. Une détection d'un seul mot prend donc le mot avec majuscule qui le suit
immédiatement — un seul mot, jamais sur un nom déjà lu en deux mots, et jamais par-dessus une
ponctuation, pour qu'un intitulé de poste ou la majuscule d'une nouvelle phrase restent à l'écart.

Les dates en français viennent d'un motif plutôt que du modèle, qui n'a pas de catégorie date pour
le français. Le motif s'appuie sur les douze noms de mois : `2 avril 2026`, `juin 2026` et
`18/04/2026` sont signalés, mais pas un `mars` isolé ni un nombre dans un tableau budgétaire. Le
modèle anglais signale ses propres dates comme avant.

Les noms sont lus par un modèle propre à une langue, celle affichée au-dessus de la liste ; les
motifs comme les IBAN et les adresses e-mail ne dépendent pas de la langue. Un document lu dans la
mauvaise langue a des noms largement faux : c'est pourquoi la langue devinée est affichée et
corrigeable plutôt que cachée.

Le niveau de confiance du détecteur s'affiche en mots, mais seulement quand il a un sens : un motif
avec une clé de contrôle vérifiée et une suite de chiffres qui ressemble seulement à un numéro de
téléphone n'affirment pas la même chose. Les noms, organisations, lieux et dates n'en portent
pas : le modèle leur donne à tous le même score, l'afficher ne dirait rien.

### Nom de la copie

La copie s'appelle `nomdorigine-anonymise` en français, `nomdorigine-anonymized` en anglais, et garde
l'extension d'origine. Un fichier existant n'est jamais écrasé : un suffixe numéroté (`-2`, `-3`)
est ajouté à la place.

## Restaurer une copie anonymisée

La restauration est facultative. Quand vous anonymisez avec des **étiquettes** (Remplacer), vous
pouvez cocher **Permettre de restaurer ce document plus tard** et choisir un mot de passe.
L'application écrit alors une clé de restauration à côté de la copie, nommée d'après elle
(`rapport-anonymise.docx.restore`). La clé contient les valeurs d'origine, chiffrées avec votre mot
de passe (scrypt + AES-256-GCM) ; sans le mot de passe, elle ne révèle rien.

Pour restaurer, ouvrez **Restaurer des documents anonymisés**, sélectionnez les documents anonymisés
(et leurs clés si elles ne sont pas à côté), saisissez le mot de passe et choisissez un dossier de
sortie. Une nouvelle copie est écrite (`-restaure` en français, `-restored` en anglais) ; le
document anonymisé n'est jamais modifié.

- **Partagez la copie anonymisée, jamais la clé.** Toute personne qui a la clé et son mot de passe
  peut remettre les données personnelles.
- **Un mot de passe perdu ne peut pas être récupéré.** La copie ne peut alors plus être restaurée.
- **Seules les étiquettes peuvent être annulées.** Les valeurs masquées, effacées, hachées ou
  chiffrées ne sont pas restaurées.
- **Seules les copies faites par cette application peuvent être restaurées.** La copie peut avoir
  été modifiée, déplacée, renommée ou réécrite par une IA, même dans un autre format (une copie
  `.docx` et une réponse `.md` partagent la clé) : elle est restaurée tant qu'elle contient au moins
  une étiquette de la clé. Les étiquettes supprimées pendant la modification, et celles que la clé
  ne connaît pas (une IA peut en inventer), sont listées après la restauration ; les étiquettes
  inconnues restent telles quelles.
- **Les étiquettes résistent à la reformulation d'une IA.** Une étiquette dont la casse ou la langue
  a changé (`[Personne 1]` ou `[PERSON 1]` pour `[PERSONNE 1]`) est quand même restaurée. Une
  étiquette sans ses crochets ne l'est pas. Quand vous envoyez la copie à une IA, ajoutez à votre
  demande : _« Conserve exactement les étiquettes entre crochets comme [PERSONNE 1], sans les
  traduire ni les modifier. »_
- **C'est la première forme d'une valeur qui revient.** Si « Marie Lefebvre » et « MARIE LEFEBVRE »
  ont toutes deux été remplacées par `[PERSONNE 1]`, les deux redeviennent « Marie Lefebvre ».
- Les étiquettes placées là où le format ne réécrit pas, comme les formules de tableur, restent
  telles quelles et sont signalées.

## Mises à jour

Au démarrage, l'application vérifie sur GitHub si une nouvelle version existe. Si c'est le cas, un
message en haut de la fenêtre le signale, avec un bouton **Voir la mise à jour** qui ouvre
**Paramètres → Mises à jour**. Vous y voyez le numéro de la version et ses notes, puis vous
choisissez de cliquer sur **Télécharger et installer**, puis sur **Redémarrer maintenant** : rien
n'est téléchargé sans vous. Hors ligne, la vérification échoue sans message et l'application
continue de fonctionner.

Pour ne vérifier que lorsque vous le demandez, décochez **Rechercher une mise à jour au démarrage**
dans **Paramètres → Mises à jour** et utilisez le bouton **Rechercher une mise à jour**. Les mises à
jour sont signées, et l'application refuse celle dont la signature ne correspond pas.

Les versions 0.3.0 et antérieures ne peuvent pas se mettre à jour seules : installez une fois la
version suivante à la main depuis la [page des versions](https://github.com/hrenaud/ia-toolbox/releases).

## Contribuer

Les développeurs trouveront comment compiler l'application, lancer les tests, son architecture et
la publication des versions dans [CONTRIBUTING.md](CONTRIBUTING.md) (en anglais).
