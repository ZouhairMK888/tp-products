# TP Redis · Catalogue de produits

Cette API Express importe le catalogue DummyJSON dans MongoDB et met chaque page de résultats en cache dans Redis pendant 60 secondes.

## Démarrage

Utiliser Node.js 22 ou 24, npm, MongoDB et Redis. Si les deux services sont déjà disponibles en local sur leurs ports par défaut, passer directement à l’installation. Sinon, avec Docker, lancer les deux conteneurs suivants.

```sh
docker run -d --name tp-mongo -p 127.0.0.1:27017:27017 mongo:7
docker run -d --name tp-redis -p 127.0.0.1:6379:6379 redis:7
```

Dans le dossier du projet, exécuter les commandes suivantes.

```sh
npm install
npm start
```

Le serveur écoute sur http://localhost:3000. Les variables facultatives `PORT`, `MONGO_URL` et `REDIS_URL` permettent de changer les valeurs par défaut `3000`, `mongodb://127.0.0.1:27017/tp_redis` et `redis://127.0.0.1:6379`.

## Vérification rapide

Dans un second terminal, exécuter les requêtes dans cet ordre, en moins d’une minute.

```sh
curl -X POST http://localhost:3000/seed/products
curl -X POST http://localhost:3000/seed/products
curl "http://localhost:3000/products?limit=2&skip=0"
curl "http://localhost:3000/products?limit=2&skip=0"
curl "http://localhost:3000/products?limit=2&skip=2"
```

| Requête | Résultat attendu sur une base et un cache initialement vides |
| --- | --- |
| Premier import | `inserted` et `total` correspondent à la taille du catalogue. |
| Deuxième import | `inserted` vaut 0 si le catalogue est inchangé. |
| Première page | `MISS` et les deux premiers produits lus dans MongoDB. |
| Même URL | `HIT` et les mêmes produits lus dans Redis. |
| Page suivante | `MISS` et les deux produits suivants. |

## Fonctionnement

- **POST /seed/products** utilise [DummyJSON](https://dummyjson.com/products?limit=0) avec `limit=0` pour récupérer tout le catalogue. Un index unique sur `id` et des opérations `upsert` avec `$setOnInsert` préservent les produits existants. La route accepte aussi GET pour un essai dans le navigateur.
- **GET /products** trie par `id` croissant. `skip` indique combien de produits ignorer (0 par défaut) et `limit` combien retourner au maximum (10 par défaut). Les deux paramètres sont des entiers de 0 à 2 147 483 647, avec un minimum de 1 pour `limit`. Une valeur invalide renvoie HTTP 400.
- **Cache** — La clé contient la version du catalogue et l’URL complète, paramètres compris. Un import qui ajoute des produits incrémente la version. Les anciennes pages deviennent immédiatement inaccessibles et expirent automatiquement.
- **Durée** — Le serveur recalcule `duration` en millisecondes à chaque requête, avant l’envoi de la réponse. Redis conserve uniquement les données de la page.

## Tests d’intégration

Laisser le serveur actif et exécuter `npm test` dans un second terminal. Les tests utilisent le vrai catalogue et alimentent la base configurée. Ils vérifient le deuxième import, la transition MISS → HIT, la séparation des pages, la durée, une page vide et les erreurs de pagination.
