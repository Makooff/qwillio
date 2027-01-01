-- Les heures de rendez-vous du fondateur, données par lui le 01/01/2027.
-- DO NOTHING : si une ligne existe, elle a été réglée dans l'admin, et c'est
-- elle qui compte.
INSERT INTO "prospecting_settings" ("id", "booking_open", "week_hours", "updated_at")
VALUES ('main', true, '{
  "monday":    { "open": true,  "from": "09:00", "to": "20:00" },
  "tuesday":   { "open": true,  "from": "09:00", "to": "20:00" },
  "wednesday": { "open": true,  "from": "09:00", "to": "17:00" },
  "thursday":  { "open": true,  "from": "09:00", "to": "20:00" },
  "friday":    { "open": true,  "from": "09:00", "to": "20:00" },
  "saturday":  { "open": true,  "from": "09:00", "to": "18:00" },
  "sunday":    { "open": false, "from": "10:00", "to": "16:00" }
}'::jsonb, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
