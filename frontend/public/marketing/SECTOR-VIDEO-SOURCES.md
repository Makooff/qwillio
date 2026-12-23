# Sector hero video sources

All six clips are illustrative licensed stock footage — **not Qwillio clients
and not endorsements**. No footage was taken from Bonnie or any customer.

## Playlist (frontend/src/components/v2/HospitalityBackdrop.tsx)

| Slot | File | Context |
|---|---|---|
| 1 | `service-cafe.mp4` / `service-cafe.webp` | Café service (pre-existing asset, see VIDEO-SOURCE.md) |
| 2 | `sector-dentist.mp4` / `sector-dentist.webp` | Dentist and assistant with a patient |
| 3 | `sector-salon.mp4` / `sector-salon.webp` | Barbershop haircut |
| 4 | `sector-garage.mp4` / `sector-garage.webp` | Mechanic working on a car engine |
| 5 | `sector-bakery.mp4` / `sector-bakery.webp` | Baker kneading dough |
| 6 | `sector-clinic.mp4` / `sector-clinic.webp` | Clinic staff at the reception desk |

Plumbers, lawyers, electricians and vets were searched on 18/12/2026: every
matching clip was under Mixkit's **Restricted** License, so none is used. Only
clips whose page says "Free License" go into this playlist.

## Mixkit Stock Video Free License (verified "Free License" on each page)

- License terms: https://mixkit.co/license/#videoFree — commercial use allowed,
  modification allowed, no attribution required, not a Restricted License.

### 1. Barbershop haircut — `sector-salon.*`
- Page: https://mixkit.co/free-stock-video/barber-showing-the-haircut-to-his-client-43233/
- Asset: https://assets.mixkit.co/videos/43233/43233-720.mp4
- Source: 1280x720 H.264, 9.76 s, 3.20 MB (downloaded 2026-10-30).
- Derivative: trimmed t=1–9 s, no audio (`-an`), re-encoded H.264 CRF 27,
  `-movflags +faststart`; poster = WebP frame at t=2 s (quality 70).
- Result: `sector-salon.mp4` 820 KB (8 s, 1280x720), `sector-salon.webp` 37 KB.

### 2. Baker kneading dough — `sector-bakery.*`
- Page: https://mixkit.co/free-stock-video/hands-of-a-baker-kneading-a-dough-42467/
- Asset: https://assets.mixkit.co/videos/42467/42467-720.mp4
- Source: 1280x720 H.264, 12.05 s, 4.48 MB (downloaded 2026-10-30).
- Derivative: trimmed t=2–10 s, no audio, re-encoded H.264 CRF 27, faststart;
  poster = WebP frame at t=2 s (quality 70).
- Result: `sector-bakery.mp4` 1.47 MB (8 s, 1280x720), `sector-bakery.webp` 12 KB.

### 3. Dentist — `sector-dentist.*`
- Page: https://mixkit.co/free-stock-video/dentist-and-his-assistant-working-with-a-patient-12139/
- Asset: https://assets.mixkit.co/videos/12139/12139-720.mp4 (1280x720, 12 s, 3.7 MB, downloaded 2026-12-18).
- Derivative: trimmed t=1–9 s, no audio, H.264 CRF 27, faststart; poster WebP at t=2 s (q70).
- Result: 913 KB mp4, 40 KB webp.

### 4. Garage — `sector-garage.*`
- Page: https://mixkit.co/free-stock-video/mechanic-repairing-a-car-engine-4716/
- Asset: https://assets.mixkit.co/videos/4716/4716-720.mp4 (1280x720, 11.6 s, 3.5 MB, downloaded 2026-12-18).
- Derivative: trimmed t=1–9 s, same encoding. Result: 794 KB mp4, 31 KB webp.

### 5. Clinic reception — `sector-clinic.*`
- Page: https://mixkit.co/free-stock-video/clinic-staff-at-a-hospital-reception-4766/
- Asset: https://assets.mixkit.co/videos/4766/4766-720.mp4 (1280x720, 12.4 s, 3.6 MB, downloaded 2026-12-18).
- Derivative: trimmed t=2–10 s, same encoding. Result: 641 KB mp4, 27 KB webp.

## Re-encode in high quality (2026-12-18)

The derivatives above were 1280x720 at CRF 27 (0.6 to 1.5 Mb/s): blocky and
soft once stretched to a desktop hero. Every clip, the café included, is now
re-cut from the Mixkit **1080p** asset (`<id>-1080.mp4`, same pages, same Free
License) with the same in and out points, in two files:

- `<name>.mp4`: 1920x1080, H.264 High, CRF 21, preset slow, no audio,
  faststart (2.9 to 6 MB). Served when the screen is at least 1024 px wide.
- `<name>-720.mp4`: 1280x720, CRF 23 (1 to 2.3 MB). Served to narrower screens.
- Posters: WebP frame at t=2 s, quality 78 (the café keeps its existing
  poster and `srcset`, which the page uses as its LCP image).

Slow or data-saving connections still get the poster only.

## Playback notes
- One `<video>` with a single `<source>` per active clip (`key={clip.src}`) so
  only the current clip downloads; `onEnded` advances and wraps around.
- Errors skip to the next clip and are bounded (`MAX_ERRORS = CLIPS.length + 1`), after which
  only the poster image remains.
- `prefers-reduced-motion`: no video is mounted; the static poster stays.
- Paused state persists across clip changes.
