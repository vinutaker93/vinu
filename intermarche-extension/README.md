# Extension Chrome – Création de compte Intermarché

1. `chrome://extensions` → activer le mode développeur → « Charger l'extension non empaquetée » → choisir ce dossier.
2. Ouvrir l'icône de l'extension, remplir e-mail / mot de passe / prénom / nom / date, cliquer « Lancer ».
3. Le script enchaîne : e-mail+mdp → identité → « Je crée une carte » → 2 conditions → Suivant → Valider.
4. Le numéro de carte détecté s'affiche dans la popup (stocké dans chrome.storage).

Mot de passe : 8 car., 1 majuscule, 1 minuscule, 1 chiffre, 1 spécial.
Les sélecteurs reposent sur les textes/placeholders visibles ; si le site change, ajuster `content.js`.
