# Osram Lightify

Deine Osram-Lightify-Lampen, -Streifen, -Panels und -Steckdosen in Gladys, über
das Lightify-Gateway in deinem eigenen Netzwerk: Ein/Aus, Helligkeit,
Weißtemperatur und Farbe, für jede Lampe und jede Lightify-Gruppe.

Osram hat die Lightify-Cloud abgeschaltet, aber das Gateway antwortet weiterhin
im lokalen Netzwerk (TCP-Port 4000): Das nutzt diese Integration. Kein Konto,
kein Internet.

> **Developed without the hardware: feedback welcome.** Ohne die Hardware
> entwickelt, Rückmeldungen willkommen: Die Integration wurde nach dem Protokoll
> der Home-Assistant-Integration `osramlightify` geschrieben und gegen ein
> nachgebildetes Gateway getestet, das die Antworten eines echten wiedergibt.
> Wenn sich etwas mit deinem Gateway anders verhält, eröffne bitte ein Issue:
> https://github.com/guim31/gladys-lightify/issues

Diese Integration steht in keiner Verbindung zu Osram, Ledvance oder Lightify.

## Voraussetzungen

- Ein Lightify-Gateway (der WLAN-Hub), bereits mit der Lightify-App eingerichtet,
  als sie noch funktionierte, mit gekoppelten Lampen. Lampen und Gruppen werden
  aus dem Gateway gelesen: Gladys kann sie nicht koppeln.
- Das Gateway im selben Netzwerk wie Gladys, mit einer festen IP-Adresse (eine
  DHCP-Reservierung in deinem Router).
- Gladys 5.1 oder neuer.

## Installation

1. Öffne in Gladys **Integrationen → Von GitHub installieren**.
2. Gib `https://github.com/guim31/gladys-lightify` ein.
3. Öffne die Konfiguration der Integration, gib die Adresse des Gateways ein und
   speichere.
4. Füge im Tab **Erkennung** die gewünschten Lampen und Gruppen hinzu.

## Konfiguration

### Das Gateway

- **Gateway-Adresse**: die IP-Adresse (oder der Hostname) des Gateways, zum
  Beispiel `192.168.1.60`. Der Port ist immer 4000.
- **Leseintervall**: Das Gateway meldet Änderungen nicht von selbst (eine in
  einer anderen App geschaltete Lampe, eine nicht erreichbare Lampe): Gladys
  liest alle Lampen in diesem Abstand, mit einer einzigen Anfrage.
  Standardmäßig alle 10 Sekunden.

### Gruppen und Übergänge

- **Gruppen importieren**: ein Gladys-Gerät pro Lightify-Gruppe, das alle ihre
  Lampen mit einem Befehl schaltet. Standardmäßig an.
- **Zu importierende Gruppen**: Namen oder Nummern, durch Kommas getrennt, zum
  Beispiel `Wohnzimmer, 3`. Leer: alle Gruppen.
- **Übergang**: wie lange die von Gladys gesendeten Helligkeits-, Farb- und
  Temperaturänderungen dauern (keiner, 0,5 s bis 5 s). Ein- und Ausschalten
  sind immer sofort.
- **Sprache der Gerätenamen**: die Sprache der Funktionsnamen und der Namen für
  Lampen und Gruppen ohne Namen im Gateway.

## Geräte

Jede Lampe erhält die Funktionen, die sie beherrscht:

| Lampe                               | Funktionen                               |
| ----------------------------------- | ---------------------------------------- |
| Festes Weiß (dimmbar)               | Licht, Helligkeit                        |
| Einstellbares Weiß                  | Licht, Helligkeit, Farbtemperatur        |
| Farbe (RGB)                         | Licht, Helligkeit, Farbe                 |
| Farbe und einstellbares Weiß (RGBW) | Licht, Helligkeit, Farbtemperatur, Farbe |
| Lightify-Steckdose                  | Steckdose                                |
| Gruppe                              | was ihre Lampen zusammen können          |

Die Farbtemperatur ist in Kelvin, im Bereich der Lampe (2700 bis 6500 K für
einstellbares Weiß, 1900 bis 6500 K für eine RGBW-Lampe). Eine Gruppe ist an,
wenn eine ihrer Lampen an ist, und zeigt die Werte ihrer ersten eingeschalteten
Lampe.

Lightify-Bewegungsmelder, Tür-/Fensterkontakte und Wandschalter werden
ausgelassen: Das Gateway meldet ihre Ereignisse nicht.

Eine Lampe, die das Gateway nicht mehr erreicht (am Wandschalter aus,
ausgesteckt), erscheint in Gladys als **aus**, bis sie wieder antwortet.

## Szenen

### Auslöser

- **Lightify-Lampe nicht erreichbar**: Das Gateway hat eine Lampe verloren.
  Filter: **Lampe** (leer: jede Lampe). Variable: **Name der Lampe**.
- **Lightify-Lampe wieder erreichbar**: Eine verlorene Lampe antwortet wieder.
  Gleicher Filter, gleiche Variable.

Zum Beispiel: Wenn die Flurlampe nach einem Stromausfall zurückkommt, schalte
sie aus.

### Aktion

**Lightify-Lampe überblenden** bringt eine Lampe oder Gruppe mit einer langen
Überblendung auf eine Helligkeit, was die üblichen Gladys-Aktionen nicht können:

- **Lampe oder Gruppe**: die Lampe oder die Gruppe.
- **Helligkeit (%)**: die zu erreichende Helligkeit; 0 schaltet die Lampe am
  Ende der Überblendung aus.
- **Überblendung (Sekunden)**: bis 3600 (eine Stunde). Leer: sofort.
- **Weißtemperatur (K)**: 1900 bis 6500, für Lampen mit einstellbarem Weiß, zu
  Beginn gesetzt. Leer: unverändert.

Eine ausgeschaltete Lampe startet bei 1 %: Ein 30-minütiges Lichtwecken ist eine
Helligkeit von 100 mit einer Überblendung von 1800.

## Dashboard-Widget

Das Widget **Lightify-Lampen** zeigt die Lampen einer Gruppe auf einen Blick,
zuerst die nicht erreichbaren, dann die eingeschalteten (mit Helligkeit), dann
die ausgeschalteten, und zwei Schaltflächen, **Alle an** und **Alle aus**.

- **Gruppe oder Lampe**: eine Lightify-Gruppe oder -Lampe. Leer: alle Lampen des
  Gateways.
- **Lampen anzeigen**: die Liste der Lampen.
- **Schaltflächen anzeigen**: die zwei Schaltflächen.

## Verbindung testen

Die Aktion **Verbindung testen** liest das Gateway und sagt, wie viele Lampen es
kennt, wie viele erreichbar sind, wie viele Gruppen es gibt und wie viele
Sensoren oder Schalter ausgelassen wurden.

## Grenzen

- Das Gateway meldet seine Änderungen nicht von selbst: Eine in einer anderen
  App geschaltete Lampe erscheint in Gladys beim nächsten Lesen (standardmäßig
  nach 10 Sekunden).
- Lightify-Szenen, -Sensoren und -Wandschalter werden nicht unterstützt.
- Lampen lassen sich in Gladys weder koppeln noch umbenennen noch gruppieren:
  Das hat die Lightify-App erledigt, und das Gateway behält es.
- Gruppennummern kommen vom Gateway: Eine gelöschte und neu angelegte Gruppe ist
  ein neues Gladys-Gerät.
- Das Gateway nimmt nur wenige Verbindungen gleichzeitig an: Lass nur ein
  Programm darauf zugreifen.

## Fehlerbehebung

- **„Das Lightify-Gateway antwortet nicht“**: Prüfe die Adresse, ob das Gateway
  Strom hat (seine LED) und ob Gladys es erreicht (gleiches Netzwerk, kein
  Gäste-WLAN).
- **Eine Lampe ist immer aus**: Das Gateway erreicht sie nicht mehr; prüfe ihre
  Stromversorgung oder bring sie näher an eine andere Lightify-Lampe.
- **Eine Lampe zeigt ein paar Sekunden einen falschen Zustand**: Das nächste
  Lesen korrigiert ihn.

## Danksagung

- Das Protokoll stammt aus
  [python-lightify](https://github.com/tfriedel/python-lightify) (Apache-2.0,
  Mikael Magnusson, Thomas Friedel und Mitwirkende), der Bibliothek der
  Home-Assistant-Integration `osramlightify`, und die von den Tests
  wiedergegebenen Antworten eines echten Gateways aus
  [node-lightify](https://github.com/rainlake/node-lightify) (MIT, Timon
  Reinhard und Mitwirkende).
- Osram und Lightify sind Marken ihrer Inhaber; diese Integration steht in
  keiner Verbindung zu Osram.
