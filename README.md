# DSS – Orientation des étudiants

Application web PHP/MySQL d’aide au choix d’une spécialisation avec la méthode Weighted Sum Model (WSM).

## Installation avec XAMPP

1. Copier le dossier `DSS-main` dans `C:\xampp\htdocs\`.
2. Démarrer **Apache** et **MySQL** depuis XAMPP.
3. Ouvrir `http://localhost/phpmyadmin`.
4. Importer **uniquement** le fichier `database.sql`. Ce script crée la base `dss_specialization` et ses tables.
5. Vérifier dans `db.php` les paramètres `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` et `DB_PASS`. La configuration livrée correspond à `localhost`, port `3306`, base `dss_specialization`, utilisateur `root`, mot de passe vide. Adapter ces valeurs si votre MySQL utilise d’autres identifiants/port.
6. Ouvrir `http://localhost/DSS-main/page.html`.

## Important pour la base de données

- `database.sql` est le script compatible avec `api.php`.
- `dss.sql` est un ancien export incompatible, conservé comme référence. **Ne pas l’importer.**
- `database.sql` supprime et recrée les tables du projet. Si vous avez déjà des données à conserver, faites d’abord un export/sauvegarde depuis phpMyAdmin.

## Fonctionnalités

- Gestion des étudiants, spécialisations et critères.
- Saisie des notes de chaque spécialisation par critère (1 à 10).
- Calcul WSM, classement, recommandation et détection des égalités.

## Calcul WSM

Les notes sont normalisées sur [0,1] :
- Critère à maximiser : `(x - 1) / 9`.
- Critère à minimiser : `(10 - x) / 9`.
- Score final : somme de `poids × note normalisée`.

La somme des poids doit être égale à 1.
