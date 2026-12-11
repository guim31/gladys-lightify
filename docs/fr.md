# Osram Lightify

Vos ampoules, rubans, panneaux et prises Osram Lightify dans Gladys, via la
passerelle Lightify sur votre propre réseau : marche/arrêt, luminosité,
température de blanc et couleur, pour chaque ampoule et pour chaque groupe
Lightify.

Osram a fermé le cloud Lightify, mais la passerelle répond toujours sur le
réseau local (port TCP 4000) : c'est ce qu'utilise cette intégration. Pas de
compte, pas d'internet.

> **Developed without the hardware: feedback welcome.** Développée sans le
> matériel, retours bienvenus : l'intégration a été écrite à partir du protocole
> de l'intégration `osramlightify` de Home Assistant, et testée contre une
> fausse passerelle qui rejoue les réponses d'une vraie. Si quelque chose se
> passe autrement avec votre passerelle, ouvrez un ticket :
> https://github.com/guim31/gladys-lightify/issues

Cette intégration n'est pas affiliée à Osram, Ledvance ni Lightify.

## Prérequis

- Une passerelle Lightify (le boîtier Wi-Fi), déjà configurée avec l'application
  Lightify quand elle fonctionnait encore, avec ses ampoules appairées. Les
  ampoules et les groupes sont lus dans la passerelle : on ne peut pas les
  appairer depuis Gladys.
- La passerelle sur le même réseau que Gladys, avec une adresse IP fixe (un bail
  DHCP réservé dans votre box).
- Gladys 5.1 ou plus récent.

## Installation

1. Dans Gladys, ouvrez **Intégrations → Installer depuis GitHub**.
2. Saisissez `https://github.com/guim31/gladys-lightify`.
3. Ouvrez la configuration de l'intégration, saisissez l'adresse de la
   passerelle et enregistrez.
4. Dans l'onglet **Découverte**, ajoutez les ampoules et les groupes voulus.

## Configuration

### La passerelle

- **Adresse de la passerelle** : l'adresse IP (ou le nom d'hôte) de la
  passerelle, par exemple `192.168.1.60`. Le port est toujours 4000.
- **Intervalle de lecture** : la passerelle ne signale pas d'elle-même les
  changements (une ampoule commutée dans une autre application, une ampoule
  hors de portée) : Gladys relit toutes les ampoules à cet intervalle, en une
  seule requête. Toutes les 10 secondes par défaut.

### Groupes et transitions

- **Importer les groupes** : un appareil Gladys par groupe Lightify, qui commute
  toutes ses ampoules en une commande. Activé par défaut.
- **Groupes à importer** : noms ou numéros séparés par des virgules, par
  exemple `Salon, 3`. Vide : tous les groupes.
- **Transition** : durée des changements de luminosité, de couleur et de
  température envoyés par Gladys (aucune, 0,5 s à 5 s). L'allumage et
  l'extinction sont toujours immédiats.
- **Langue des noms des appareils** : la langue des noms des fonctionnalités, et
  des noms donnés aux ampoules et groupes sans nom dans la passerelle.

## Appareils

Chaque ampoule reçoit les fonctionnalités qu'elle sait faire :

| Ampoule                          | Fonctionnalités                                        |
| -------------------------------- | ------------------------------------------------------ |
| Blanc fixe (variable)            | Éclairage, Luminosité                                  |
| Blanc réglable                   | Éclairage, Luminosité, Température de couleur          |
| Couleur (RGB)                    | Éclairage, Luminosité, Couleur                         |
| Couleur et blanc réglable (RGBW) | Éclairage, Luminosité, Température de couleur, Couleur |
| Prise Lightify                   | Prise                                                  |
| Groupe                           | ce que savent faire ses ampoules, réunies              |

La température de couleur est en kelvins, dans la plage de l'ampoule (2700 à
6500 K pour un blanc réglable, 1900 à 6500 K pour une ampoule RGBW). Un groupe
est allumé quand l'une de ses ampoules l'est, et montre les valeurs de sa
première ampoule allumée.

Les détecteurs de mouvement, détecteurs d'ouverture et interrupteurs muraux
Lightify sont laissés de côté : la passerelle ne signale pas leurs événements.

Une ampoule que la passerelle ne joint plus (coupée à l'interrupteur,
débranchée) apparaît **éteinte** dans Gladys jusqu'à ce qu'elle réponde de
nouveau.

## Scènes

### Déclencheurs

- **Ampoule Lightify injoignable** : la passerelle a perdu une ampoule. Filtre :
  **Ampoule** (vide : n'importe laquelle). Variable : **Nom de l'ampoule**.
- **Ampoule Lightify de nouveau joignable** : une ampoule perdue par la
  passerelle répond de nouveau. Même filtre, même variable.

Par exemple : quand l'ampoule de l'entrée revient après une coupure de courant,
l'éteindre.

### Action

**Fondu d'une ampoule Lightify** amène une ampoule ou un groupe à une
luminosité par un long fondu, ce que les actions habituelles de Gladys ne
savent pas faire :

- **Ampoule ou groupe** : l'ampoule ou le groupe.
- **Luminosité (%)** : la luminosité à atteindre ; 0 éteint l'ampoule à la fin
  du fondu.
- **Fondu (secondes)** : jusqu'à 3600 (une heure). Vide : immédiat.
- **Température de blanc (K)** : de 1900 à 6500, pour les ampoules à blanc
  réglable, appliquée au début. Vide : inchangée.

Une ampoule éteinte part de 1 % : un réveil lumineux de 30 minutes, c'est une
luminosité de 100 avec un fondu de 1800.

## Widget du tableau de bord

Le widget **Ampoules Lightify** montre les ampoules d'un groupe d'un coup
d'œil, les injoignables d'abord, puis les allumées (avec leur luminosité), puis
les éteintes, et deux boutons, **Tout allumer** et **Tout éteindre**.

- **Groupe ou ampoule** : un groupe ou une ampoule Lightify. Vide : toutes les
  ampoules de la passerelle.
- **Afficher les ampoules** : la liste des ampoules.
- **Afficher les boutons** : les deux boutons.

## Tester la connexion

L'action **Tester la connexion** lit la passerelle et indique combien elle
compte d'ampoules, combien sont joignables, combien de groupes, et combien de
capteurs ou d'interrupteurs ont été laissés de côté.

## Limites

- La passerelle ne pousse pas ses changements : une ampoule commutée dans une
  autre application apparaît dans Gladys à la lecture suivante (10 secondes par
  défaut).
- Les scènes, capteurs et interrupteurs muraux Lightify ne sont pas pris en
  charge.
- On ne peut ni appairer, ni renommer, ni grouper les ampoules depuis Gladys :
  l'application Lightify l'a fait, et la passerelle le garde.
- Les numéros de groupes viennent de la passerelle : un groupe supprimé puis
  recréé est un nouvel appareil Gladys.
- La passerelle accepte peu de connexions à la fois : gardez un seul programme
  qui la lit.

## Dépannage

- **« La passerelle Lightify ne répond pas »** : vérifiez l'adresse, que la
  passerelle est alimentée (son voyant), et que Gladys la joint (même réseau,
  pas de Wi-Fi invité).
- **Une ampoule apparaît toujours éteinte** : la passerelle ne la joint plus ;
  vérifiez son alimentation, ou rapprochez-la d'une autre ampoule Lightify.
- **Une ampoule montre un mauvais état quelques secondes** : la lecture
  suivante le corrige.

## Crédits

- Le protocole vient de
  [python-lightify](https://github.com/tfriedel/python-lightify) (Apache-2.0,
  Mikael Magnusson, Thomas Friedel et contributeurs), la bibliothèque de
  l'intégration `osramlightify` de Home Assistant, et les réponses d'une vraie
  passerelle rejouées par les tests viennent de
  [node-lightify](https://github.com/rainlake/node-lightify) (MIT, Timon
  Reinhard et contributeurs).
- Osram et Lightify sont des marques de leurs propriétaires ; cette intégration
  n'est pas affiliée à Osram.
