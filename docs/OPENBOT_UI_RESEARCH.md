# Głęboka Analiza Architektury UI OpenBot
**Projekt referencyjny:** `nightly-labs/openbot` (PolyForm Noncommercial License)  
**Cel:** Rebuild interfejsu desktopowego MCP Code (Tauri 2 + React) w oparciu o pryncypia projektowe i inżynieryjne OpenBot.

---

## 1. Architektura Powłoki Okna (App Shell & Workspace)

### 1.1 Układ Siatki (CSS Grid)
W OpenBot (`src/renderer/src/WorkspaceShell.tsx` oraz `src/renderer/src/styles/app-shell.css`) zastosowano 3-kolumnowy układ siatki:
- **Server Rail / Activity Bar:** Stała szerokość 64px (`--openbot-server-rail: 64px`).
- **Sidebar (Panel boczny):** Elastyczny, domyślnie 280px (`LEFT_PANEL_DEFAULT = 280`, min: 128px, max: 400px, stan compact: 88px).
- **Obszar Roboczy (Main Canvas):** `minmax(0, 1fr)` z dedykowanymi marginesami i hierarchią ramek (`.app-frame`).

### 1.2 Hierarchia Powierzchni (Surface Hierarchy)
OpenBot buduje głębię nie przez ostre cienie, lecz subtelne poziomy jasności/kontrastu tła:
- **Frame (`#090909` / `#0d0d0d`):** Najciemniejsza, zewnętrzna powłoka okna (window glass chrome).
- **Sidebar (`#0f0f11` / `#1a1a1a`):** Pół-matowa nawigacja boczna.
- **Canvas (`#111113` / `#161618`):** Właściwy obszar konwersacji.
- **Surface (`#1a1a1d` / `#212121`):** Karty, pływający kompozytor wiadomości, okna modalne.
- **Surface Raised (`#202024` / `#242424`):** Wyniesione menu, popover, badge modeli.

---

## 2. System Tokenów i Typografia

Zbadano `packages/brand/src/tokens.css` oraz `packages/brand/src/tokens-light.css`:

### 2.1 Skala Tekstu (OpenBot calibrated)
- `xs`: 11px (`0.6875rem`) — etykiety metadanych, znaczniki czasu.
- `sm`: 12px (`0.75rem`) — etykiety pomocnicze, opisy projektów.
- `md`: 13px / 14px (`0.8125rem` / `0.875rem`) — główny tekst interfejsu (body).
- `lg`: 16px (`1rem`) — nagłówki sekcji, tytuły kart.
- `xl`: 18px (`1.125rem`) — tytuły paneli bocznych i dialogów.
- `2xl`: 24px (`1.5rem`) — nagłówek ekranu powitalnego (Welcome Hero).

### 2.2 Mikro-typografia i Tracking
- Zmniejszony tracking dla większych nagłówków: `-0.03em` do `-0.015em`.
- Płynny tracking dla etykiet kapitalikami (`tracking-caps`): `0.06em` do `0.1em`.
- Font podstawowy: `Inter Variable`, renderowany z wygładzaniem subpikselowym (`-webkit-font-smoothing: antialiased`).

### 2.3 Kontrolki i Promienie (Radii & Controls)
- Wysokości kontrolek: xs=24px, sm=28px, md=32px, lg=36px, xl=40px.
- Promienie zaokrągleń: karty 14px, modal 16px, bańki czatu 20px, badge pill 999px.

---

## 3. Kluczowe Wzorce Interakcji OpenBot

### 3.1 Sidebar Mark Animation (Znacznik Selekcji Projektu)
Zamiast agresywnego podświetlenia całego tła wiersza, OpenBot stosuje precyzyjny wskaźnik boczny (`3px width`):
- Stan spoczynku: wysokość `0px`.
- Hover: animacja wysokości do `12px`.
- Selekcja (`selected` / `active`): wysokość rozwijana sprężynowo (`--ease-spring: cubic-bezier(0.23, 1, 0.32, 1)`) do `24px`.

### 3.2 Zintegrowany Kompozytor Wiadomości (Embedded Composer)
- W stanie pustym (Empty Welcome State) kompozytor nie wisi odizolowany na dole ekranu, lecz tworzy spójną „wyspę powitalną” (Welcome Island) z maskotką Mico.
- W momencie pojawienia się historii rozmowy, kompozytor naturalnie dokuje na dole widoku z precyzyjnymi przejściami focus/blur.

### 3.3 Status Połączenia i Bezpieczeństwo
- Jawne i uczciwe prezentowanie stanu API (brak fałszywych wskaźników AI).
- Oddzielenie uprawnień projektu (read/edit/run) z wymogiem lokalnej akceptacji (Local Approval Model).

---

## 4. Adaptacja w MCP Code (Tauri 2 + React)

1. **Przeniesienie SolidJS -> React 19:** Zastąpienie prymitywów reaktywnych czystymi hookami `useCallback` i `useMemo` oraz `motion/react` (Framer Motion) dla przejść sprężynowych.
2. **Kompilacja i Dystrybucja:** Wdrożenie wyczyszczonego arkusza `design-tokens.css` oraz `chat.css` z zachowaniem natywnego backendu Tauri oraz Python MCP sidecara.
