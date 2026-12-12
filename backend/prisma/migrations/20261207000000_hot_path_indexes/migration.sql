-- Index des chemins chauds (07/12/2026). ADDITIF uniquement.
--
-- Chacun sert une requete qui tourne soit PENDANT un appel (pont voice-core),
-- soit a chaque ouverture du portail. Sans eux, Postgres filtrait en balayant
-- toutes les lignes du client, voire toute la table.
--
-- Pas de CONCURRENTLY: `prisma migrate deploy` execute la migration dans une
-- transaction, et CREATE INDEX CONCURRENTLY y est refuse. Les tables sont
-- petites a ce stade, le verrou d'ecriture reste bref.

-- GET /api/voice-core/context/by-number/:trunkNumber, au DECROCHE de chaque
-- appel: `WHERE vapi_phone_number IN (...)` sur la fiche client. Aucun index:
-- balayage de `clients` entier avant que l'agent ne dise bonjour.
CREATE INDEX IF NOT EXISTS "clients_vapi_phone_number_idx"
  ON "clients" ("vapi_phone_number");

-- Meme requete, branche des lignes supplementaires:
-- `client_phone_numbers.number IN (...) AND is_active`.
CREATE INDEX IF NOT EXISTS "client_phone_numbers_number_idx"
  ON "client_phone_numbers" ("number");

-- GET /api/voice-core/caller (compte des appels du numero, au decroche),
-- filtre `?phone=` de la page Appels, contexte d'un rendez-vous:
-- `client_id = $1 AND caller_number IN (...)`.
CREATE INDEX IF NOT EXISTS "client_calls_client_id_caller_number_idx"
  ON "client_calls" ("client_id", "caller_number");

-- Calendrier du portail (un mois), rendez-vous a venir, creneaux pris d'un
-- jour (`bookings/day`), compteur « a venir » de l'apercu:
-- `client_id = $1 AND booking_date BETWEEN ...` trie par booking_date.
-- Les index separes (client_id) et (booking_date) obligeaient a choisir l'un
-- ou a les combiner en bitmap; le composite sert le filtre ET le tri.
CREATE INDEX IF NOT EXISTS "client_bookings_client_id_booking_date_idx"
  ON "client_bookings" ("client_id", "booking_date");
