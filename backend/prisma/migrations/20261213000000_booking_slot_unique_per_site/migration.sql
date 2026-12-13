-- ═══════════════════════════════════════════════════════════════════
-- MULTI-SITES: la règle anti-double-réservation porte désormais le SITE.
--
-- Décision du propriétaire, 13/12/2026 (« 2B »): un client à deux cabinets
-- doit pouvoir prendre 10 h à Bruxelles ET 10 h à Liège. L'ancien index
-- `client_bookings_slot_unique` (client, jour, heure) l'interdisait.
--
-- Le nouvel index ajoute `COALESCE(location_id, <uuid nul>)`:
--  - un client SANS site garde exactement la même protection (toutes ses
--    lignes portent le même uuid nul, donc un créneau = une réservation);
--  - chaque site a sa propre grille;
--  - COALESCE et non la colonne nue: en Postgres deux NULL sont DISTINCTS
--    dans un index unique, donc la colonne nue rendrait les doubles
--    réservations possibles à tout client sans site.
--
-- Aucune vérification de doublons n'est nécessaire: le nouvel index est
-- STRICTEMENT plus permissif que l'ancien, toute base valide pour l'ancien
-- l'est pour lui. Ordre: créer le nouveau AVANT de déposer l'ancien, pour
-- qu'il n'existe aucun instant sans protection. Aucune donnée n'est touchée.
-- ═══════════════════════════════════════════════════════════════════

CREATE UNIQUE INDEX IF NOT EXISTS "client_bookings_slot_site_unique"
  ON "client_bookings" (
    "client_id",
    COALESCE("location_id", '00000000-0000-0000-0000-000000000000'::uuid),
    "booking_date",
    "booking_time"
  )
  WHERE "status" = 'confirmed' AND "booking_time" IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
     WHERE c.relname = 'client_bookings_slot_site_unique'
       AND i.indrelid = 'client_bookings'::regclass
       AND i.indisvalid AND i.indisunique AND i.indisready
  ) THEN
    RAISE EXCEPTION 'client_bookings_slot_site_unique introuvable ou invalide: l''ancien index est CONSERVÉ, déploiement bloqué.';
  END IF;
END $$;

DROP INDEX IF EXISTS "client_bookings_slot_unique";
