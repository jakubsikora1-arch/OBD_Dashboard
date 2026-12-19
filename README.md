# OBD Dashboard PWA · iPhone Safari + beacio

Profil vozidla: Hyundai i30 CW (FD), 2010, 1.4 MPI 80 kW, manuální převodovka.

## Použití na iPhonu
1. Otevři HTTPS GitHub Pages v běžné kartě Safari, nikoli jako Home Screen web app.
2. Nastavení iOS → Aplikace → Safari → Rozšíření → beacio → Povolit; oprávnění Other Websites nastav na Allow.
3. Obnov stránku. Ověř stav „Web Bluetooth dostupné · beacio aktivní“.
4. Klepni na Připojit BLE a vyber ELM327. Při potížích vyber GATT charakteristiky ručně.

## Provoz
Aplikace používá standardní `navigator.bluetooth.requestDevice`; beacio SDK není nutné. ELM příkazy jsou serializovány frontou. BLE relace se při odpojení ruší. Lokální záznam jízd lze exportovat do CSV; Safari může na pozadí měření pozastavit, nepřetržitý záznam není garantován.

## Omezení
- Bez beacio Safari neposkytuje Web Bluetooth.
- Background BLE není v této verzi aktivováno.
- Standardní OBD-II pokrývá podporované PID motoru a Mode 03/04 DTC; ne ABS, airbag, převodovku ani proprietární Hyundai diagnostiku.
- ATRV je napětí hlášené adaptérem, nikoliv náhrada multimetru.
- Zařazený převodový stupeň nelze standardním OBD-II spolehlivě zjistit.
- S aplikací nemanipuluj za jízdy.

GitHub Pages nasazení z větve `main`; service worker cache používá verzi v06. Po nasazení obnov stránku v Safari.

## Stabilita mini adaptéru ELM327 v2.1
Verze v06 používá sekvenční příkazy, po timeoutu zastaví relaci (aby se opožděná odpověď nepřiřadila jinému PID), omezuje frekvenci doplňkových PID a přijímá ATRV pouze v rozsahu 6–18 V. Pokud ECU neposkytne bitmapu podporovaných PID, dotazuje se jen RPM, rychlosti a teploty chladicí kapaliny. Po timeoutu je nutné adaptér odpojit a znovu připojit.
