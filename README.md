# OBD Dashboard PWA

Prototyp OBD-II dashboardu pro iPhone + ELM327 BLE. Hosting: GitHub Pages.

## Profil vozidla
- Hyundai i30 CW (FD), rok 2010
- Benzínový motor 1.4 MPI, 80 kW (pravděpodobně G4FA; kód ověř podle štítku/VIN)
- Manuální převodovka

Profil slouží jako kontext pro dashboard. Standardní OBD-II PID motoru nejsou závislé na typu převodovky. Zařazený rychlostní stupeň nelze u tohoto prototypu spolehlivě určit ze standardních PID; případná podpora by vyžadovala ověření konkrétní ECU a dostupných rozšířených dat.

## Důležité omezení iOS
Safari nemá vestavěné Web Bluetooth. Pro BLE je potřeba Safari extension beacio (iOS 18+) a web musí být otevřen v běžné kartě Safari přes HTTPS. **Připnutí jako samostatná PWA na plochu není kompatibilní se Safari rozšířením.** Proto v první verzi používej Safari kartu, nikoliv režim „Otevřít jako webovou aplikaci“.

1. Nainstaluj beacio z App Store.
2. Nastavení iOS → Aplikace → Safari → Rozšíření → beacio → povolit.
3. V oprávněních povol přístup pro weby.
4. Otevři GitHub Pages URL v běžné kartě Safari a obnov stránku.
5. Ověř v aplikaci, že log hlásí „Web Bluetooth: API dostupné“.

## GitHub Pages
1. Vytvoř veřejný repozitář `obd-dashboard-pwa`.
2. Nahraj obsah tohoto projektu do kořene větve `main`.
3. GitHub → Settings → Pages → Deploy from a branch → `main` / `/(root)`.
4. Po publikování otevři HTTPS URL v Safari.

GitHub Pages podporuje HTTPS. Stránky jsou veřejně dostupné, proto sem neukládej osobní údaje ani záznamy jízd.

## BLE / ELM327
Aplikace zkusí vypsat dostupné GATT služby a charakteristiky. U běžných ELM BLE adaptérů se často používá UART-like profil, ale UUID nejsou jednotná. Automatický výběr první write a první notify charakteristiky je pouze heuristika. Pokud inicializace nefunguje, zkontroluj GATT výpis a vyber správné charakteristiky v Nastavení.

Příkazy: `ATZ`, `ATE0`, `ATL0`, `ATS0`, `ATH0`, `ATSP0`; následně OBD-II Mode 01 PID. Napětí se čte pomocí `ATRV`.

## Co prototyp zatím neumí
- Nezaručuje kompatibilitu se všemi klony ELM327.
- Spotřeba paliva zatím není dopočítávána; PID pro spotřebu není univerzálně dostupný.
- DTC dekodér je základní a pokrývá standardní odpověď Mode 03.
- Neobsahuje VAG specifické UDS/KWP diagnostické služby.
- IndexedDB a historie jízd jsou připravené jako další implementační krok, zatím se exportují pouze aktuální vzorky v paměti.
- PWA cache zajišťuje offline zobrazení, ale BLE připojení vyžaduje kompatibilní Safari + rozšíření.

## Bezpečnost
Mazání DTC (`04`) je nevratný diagnostický zásah do stavu readiness monitorů a může smazat freeze-frame data. Používej až po uložení závad a opravě příčiny.
