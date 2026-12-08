# Six Shooter Bar 🎲

**Platforma gier online w przeglądarce: chińczyk 3D w klimatycznym barze, Czółko z kamerkami i Haunted House (w budowie).**
Projekt jest ciągle rozwijany.
Działa na żywo: **[sixshooterbar.pl](https://sixshooterbar.pl)**

![Bar 3D z planszą do chińczyka](docs/bar-3d.jpg)

> 🇬🇧 *Multiplayer 3D Ludo in the browser. Custom WebGL2 engine and a dependency-free Node.js WebSocket server, plus a webcam party game (WebRTC). Built solo, from idea to VPS deployment.*

## Co tu jest

- **Chińczyk 3D dla 2–4 graczy** w barze: pokoje na kod i link zaproszenia, czat i emotki, tryb widza.
- **Własne postacie**: fryzury, stroje, czapki, zwierzaki i wzory pionków. Wybrane postacie mają własne animacje bicia.
- **Pojedynki**: przy biciu obrońca może zagrać o „szansę” w kamień-papier-nożyce.
- **Automatyczna gra za rozłączonego gracza** (gra toczy się dalej) i boty do testów przy pustym stole.
- **Czółko**: imprezowa gra w zgadywanie haseł z **kamerkami (WebRTC)**. Hasło widzą wszyscy oprócz Ciebie.
- **Haunted House**: prototyp kooperacyjnej gry w nawiedzonym domu (w trakcie budowy).
- **Panel admina** chroniony hasłem, np. do otwierania dodatkowych pokoi ponad limit.

| Ekran startowy | Czółko |
|---|---|
| ![Ekran startowy](docs/ekran-startowy.jpg) | ![Czółko](docs/czolko.jpg) |

## Technologia

- **Własny mały silnik 3D na WebGL2** (`public/gl.js`): macierze, oświetlenie, mgła, tekstury, przezroczystość i picking, czyli wybieranie obiektów kliknięciem. Bez Three.js. Modele postaci w formacie `.glb`.
- **Serwer gry w Node.js bez zewnętrznych zależności** (`server.js`): własna obsługa WebSocket, logika gry po stronie serwera (serwer pilnuje zasad, klient tylko wyświetla), limity wiadomości na gracza.
- **WebRTC** do kamerek, z własnym serwerem TURN (coturn) i tymczasowymi danymi logowania ważnymi 12 h.
- **Wdrożenie na VPS** (Ubuntu/Debian): skrypt instalacyjny stawia usługę systemd, coturn i hasło do panelu admina. Skrypt firewalla wpuszcza na port gry tylko ruch z Cloudflare.

## Uruchomienie lokalnie

Wymagany Node.js 18+.

```bash
PORT=8080 node server.js
# otwórz http://localhost:8080
```

Ustawienia są w zmiennych środowiskowych (lista w `.env.example`). Hasło do panelu admina (`ADMIN_KEY`) i sekret TURN (`TURN_SECRET`) **nie są w repozytorium**. Skrypt `install_chinczyk.sh` generuje je na serwerze.

## Wdrożenie na VPS

```bash
# w folderze z server.js, public/ i skryptami, jako root:
bash install_chinczyk.sh        # instalacja albo aktualizacja
bash firewall_cloudflare.sh     # opcjonalnie: port gry tylko dla Cloudflare
```

## Uwagi

- Zdjęcie w ramie na ścianie baru nie jest częścią repozytorium (prywatne zdjęcie), więc rama jest pusta.
- Projekt hobbystyczny, rozwijany samodzielnie z pomocą narzędzi AI.

---
Autor: **Hubert Sawicki** · [sawickipraca.pl](https://sawickipraca.pl)
