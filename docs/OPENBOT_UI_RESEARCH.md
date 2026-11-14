# OpenBot jako punkt odniesienia dla Chat MCP Code

Analiza lokalnego drzewa `openbot-main` z 14 listopada 2026 r. OpenBot jest objęty licencją PolyForm Noncommercial 1.0.0 (`openbot-main/LICENSE`). Nie kopiowano jego kodu ani zasobów do MCP Code. Poniższe obserwacje dotyczą źródła, a implementacja MCP Code pozostaje oryginalna w React i Tauri.

## Sprawdzone pliki źródłowe

- `src/renderer/src/WorkspaceShell.tsx`, `WorkspaceFrame.tsx`, `layout-constants.ts`, `app-fonts.ts`
- `src/renderer/src/features/sidebar/WorkspaceSidebar.tsx`
- `src/renderer/src/features/conversation/WorkspaceConversation.tsx`, `ConversationComposer.tsx`, `ConversationThread.tsx`, `ConversationHeader.tsx`
- `src/renderer/src/features/settings/SettingsModal.tsx`, `settings-modal.css`
- `src/renderer/src/styles.css`, `styles/base.css`, `styles/app-shell.css`, `styles/transitions.css`
- `packages/ui/src/features/sidebar/Sidebar.tsx`, `SidebarAgentRow.tsx`
- `packages/ui/src/features/conversation/styles/composer.css`, `agent-chat-empty.css`
- `packages/brand/src/tokens.css`

## Ustalenia ze źródła

- `styles.css` importuje `@fontsource-variable/inter` oraz wariant kursywy. Domyślny stos w `packages/brand/src/tokens.css` zaczyna się od `Inter Variable`, po nim następują fonty systemowe. `app-fonts.ts` pozwala aplikacji wybrać inny font z zachowaniem tego stosu jako fallback.
- Skala tekstu ma **sześć** kroków: 12, 13, 14, 16, 18 i 24 px, z przypisanymi wysokościami linii 16, 18, 20, 22, 24 i 30 px. Dodatkowy rozmiar display to 32/38 px. Wagi: 400, 500, 600, 700. Ciasny tracking: -0.1 px, normalny: 0.
- Skala odstępów obejmuje 2, 4, 6, 8, 12, 16, 24, 32 px. Wysokości kontrolek to 24, 28, 32, 36, 40 px. Promienie i kolory są osobnymi tokenami zależnymi od powierzchni i motywu.
- `WorkspaceFrame` używa CSS Grid z panelem bocznym o domyślnej szerokości 280 px (zakres 128–400 px), kolumną resizera i obszarem rozmowy `minmax(0, 1fr)`. Opcjonalny server rail dodaje kolejną kolumnę 64 px. `WorkspaceShell` dostarcza stan oraz panele, sam nie definiuje tej siatki.
- Kompozytor, wątek i nagłówek są oddzielnymi komponentami. Stany paneli i widoczność kontrolek wynikają z rzeczywistego kontekstu rozmowy. Style pustego wątku i kompozytora dopasowują zawartość do dostępnej szerokości, z odrębnymi stanami focus i kompaktowym wariantem.
- Sidebar i ustawienia mają lokalne stany hover, aktywności i focus; animacje są oszczędne i sprzężone ze zmianami stanu.

## Oryginalna adaptacja w MCP Code

- Jeden ekran Chat z własnym logo, projektami, Mico, historią wiadomości, ustawieniami i lokalnymi zgodami. Nie przeniesiono raila, systemu agentów ani kodu SolidJS z OpenBot.
- `design-tokens.css` dostarcza Inter Variable z pakietu `@fontsource-variable/inter` (OFL), spójną skalę 12–24 px i neutralne powierzchnie. WebView2 w uruchomionej aplikacji potwierdził załadowanie fontu.
- `ChatApp.tsx` i `chat.css` implementują oryginalny układ React/Tauri, w tym wiersze projektów, kompozytor, menu działań i panele ustawień. Połączenie OpenAI oraz stan MCP pochodzą z rzeczywistego backendu.
- Dodatkowe efekty pochodzą z pakietów MIT `border-beam` 1.4.1, `thinking-orbs` 0.3.2 i `liquid-gooey` 0.2.2. Beam i Orb uruchamiają się tylko przy prawdziwej operacji Chat przekraczającej odpowiednio 3 i 2 sekundy. Gooey dotyczy jednego menu projektu. Preferencja ograniczenia ruchu wyłącza dekoracyjną animację.

## Kontrola wizualna

- `chat-production-dark.png` i `chat-production-light.png`: uruchomiony produkcyjny EXE Tauri, WebView2 1440×900.
- `chat-production-light-menu.png`: otwarte menu działań projektu w produkcyjnym EXE.
- `chat-tauri-compact-light.png`: uruchomiona aplikacja Tauri z emulowanym viewportem 980×680; brak poziomego overflow.
- Produkcyjny WebView2 potwierdził `document.fonts.check('14px Inter Variable') === true` oraz poprawne odpowiedzi `chat_status` i `snapshot` przez Tauri IPC. Bez klucza OpenAI nie było rzeczywistej odpowiedzi modelu, więc efektów Beam i Orb podczas generowania nie przedstawiono jako zweryfikowanych wizualnie.
