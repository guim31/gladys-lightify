// -----------------------------------------------------------------------------
// Every text the container produces, in the four languages of the Gladys
// interface. German says "du", Spanish "usted". Brands are not translated.
// -----------------------------------------------------------------------------

// Feature and device names, in the `language` of the configuration. They are
// frozen in Gladys once a device is created. The words are the ones of the
// Gladys light panel.
export const NAMES = {
  en: {
    light: 'Light',
    plug: 'Plug',
    brightness: 'Brightness',
    temperature: 'Color temperature',
    color: 'Color',
    group: (name) => `${name} (group)`,
    unnamedLight: (mac) => `Lightify ${String(mac).slice(-4).toUpperCase()}`,
    unnamedGroup: (n) => `Lightify group ${n}`,
  },
  fr: {
    light: 'Éclairage',
    plug: 'Prise',
    brightness: 'Luminosité',
    temperature: 'Température de couleur',
    color: 'Couleur',
    group: (name) => `${name} (groupe)`,
    unnamedLight: (mac) => `Lightify ${String(mac).slice(-4).toUpperCase()}`,
    unnamedGroup: (n) => `Groupe Lightify ${n}`,
  },
  de: {
    light: 'Licht',
    plug: 'Steckdose',
    brightness: 'Helligkeit',
    temperature: 'Farbtemperatur',
    color: 'Farbe',
    group: (name) => `${name} (Gruppe)`,
    unnamedLight: (mac) => `Lightify ${String(mac).slice(-4).toUpperCase()}`,
    unnamedGroup: (n) => `Lightify-Gruppe ${n}`,
  },
  es: {
    light: 'Luz',
    plug: 'Enchufe',
    brightness: 'Brillo',
    temperature: 'Temperatura de color',
    color: 'Color',
    group: (name) => `${name} (grupo)`,
    unnamedLight: (mac) => `Lightify ${String(mac).slice(-4).toUpperCase()}`,
    unnamedGroup: (n) => `Grupo Lightify ${n}`,
  },
};

/** An error whose message is shown in red by Gladys, in the user's language. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const CONNECTION_TEXT = {
  noHost: {
    en: 'Enter the address of the Lightify gateway in the configuration.',
    fr: "Saisissez l'adresse de la passerelle Lightify dans la configuration.",
    de: 'Gib die Adresse des Lightify-Gateways in der Konfiguration ein.',
    es: 'Introduzca la dirección de la pasarela Lightify en la configuración.',
  },
  invalidHost: {
    en: 'The gateway address is not valid: enter an IP address or a host name.',
    fr: "L'adresse de la passerelle n'est pas valide : saisissez une adresse IP ou un nom d'hôte.",
    de: 'Die Gateway-Adresse ist ungültig: Gib eine IP-Adresse oder einen Hostnamen ein.',
    es: 'La dirección de la pasarela no es válida: introduzca una dirección IP o un nombre de host.',
  },
  unreachable: {
    en: 'The Lightify gateway does not answer: check its address, its power and the network.',
    fr: 'La passerelle Lightify ne répond pas : vérifiez son adresse, son alimentation et le réseau.',
    de: 'Das Lightify-Gateway antwortet nicht: Prüfe Adresse, Stromversorgung und Netzwerk.',
    es: 'La pasarela Lightify no responde: compruebe su dirección, su alimentación y la red.',
  },
};

export const INIT_FAILED = {
  en: 'The Lightify integration could not start: see its logs.',
  fr: "L'intégration Lightify n'a pas pu démarrer : consultez ses journaux.",
  de: 'Die Lightify-Integration konnte nicht starten: Sieh dir ihre Protokolle an.',
  es: 'La integración Lightify no pudo iniciarse: consulte sus registros.',
};

export const FAILURE = {
  notConnected: {
    en: 'The Lightify gateway does not answer.',
    fr: 'La passerelle Lightify ne répond pas.',
    de: 'Das Lightify-Gateway antwortet nicht.',
    es: 'La pasarela Lightify no responde.',
  },
  refused: {
    en: 'The Lightify gateway refused the command: the light may be out of reach.',
    fr: "La passerelle Lightify a refusé la commande : l'ampoule est peut-être hors de portée.",
    de: 'Das Lightify-Gateway hat den Befehl abgelehnt: Die Lampe ist vielleicht außer Reichweite.',
    es: 'La pasarela Lightify rechazó la orden: puede que la luz esté fuera de alcance.',
  },
  notLight: {
    en: 'Choose a Lightify light or group.',
    fr: 'Choisissez une ampoule ou un groupe Lightify.',
    de: 'Wähle eine Lightify-Lampe oder -Gruppe.',
    es: 'Elija una luz o un grupo Lightify.',
  },
  badBrightness: {
    en: 'The brightness must be a whole number from 0 to 100.',
    fr: 'La luminosité doit être un nombre entier de 0 à 100.',
    de: 'Die Helligkeit muss eine ganze Zahl von 0 bis 100 sein.',
    es: 'El brillo debe ser un número entero de 0 a 100.',
  },
  badFade: {
    en: 'The fade must last 0 to 3600 seconds.',
    fr: 'Le fondu doit durer de 0 à 3600 secondes.',
    de: 'Die Überblendung muss 0 bis 3600 Sekunden dauern.',
    es: 'El fundido debe durar de 0 a 3600 segundos.',
  },
  badTemperature: {
    en: 'The color temperature must be 1900 to 6500 K.',
    fr: 'La température de couleur doit être comprise entre 1900 et 6500 K.',
    de: 'Die Farbtemperatur muss zwischen 1900 und 6500 K liegen.',
    es: 'La temperatura de color debe estar entre 1900 y 6500 K.',
  },
  notFound: {
    en: 'This Lightify light or group is no longer in the gateway: choose another one.',
    fr: "Cette ampoule ou ce groupe Lightify n'est plus dans la passerelle : choisissez-en un autre.",
    de: 'Diese Lightify-Lampe oder -Gruppe ist nicht mehr im Gateway: Wähle eine andere.',
    es: 'Esta luz o grupo Lightify ya no está en la pasarela: elija otro.',
  },
  noLights: {
    en: 'No Lightify light to switch.',
    fr: 'Aucune ampoule Lightify à commuter.',
    de: 'Keine Lightify-Lampe zum Schalten.',
    es: 'Ninguna luz Lightify que conmutar.',
  },
};

/** Report of the "Test the connection" action. */
export function checkMessage({ host, lights, reachable, groups, others }) {
  const parts = {
    en: [`Connected to ${host}: ${lights} lights (${reachable} reachable), ${groups} groups.`],
    fr: [`Connecté à ${host} : ${lights} ampoules (${reachable} joignables), ${groups} groupes.`],
    de: [`Verbunden mit ${host}: ${lights} Lampen (${reachable} erreichbar), ${groups} Gruppen.`],
    es: [`Conectado a ${host}: ${lights} luces (${reachable} accesibles), ${groups} grupos.`],
  };
  if (others > 0) {
    parts.en.push(`${others} sensors or switches left out.`);
    parts.fr.push(`${others} capteurs ou interrupteurs ignorés.`);
    parts.de.push(`${others} Sensoren oder Schalter ausgelassen.`);
    parts.es.push(`${others} sensores o interruptores omitidos.`);
  }
  return Object.fromEntries(Object.entries(parts).map(([lang, text]) => [lang, text.join(' ')]));
}

/** The connection failure of the check, with the address tried. */
export function unreachableMessage(host) {
  return {
    en: `No answer from the Lightify gateway at ${host} (port 4000): check its address, its power and the network.`,
    fr: `Pas de réponse de la passerelle Lightify à ${host} (port 4000) : vérifiez son adresse, son alimentation et le réseau.`,
    de: `Keine Antwort vom Lightify-Gateway unter ${host} (Port 4000): Prüfe Adresse, Stromversorgung und Netzwerk.`,
    es: `Sin respuesta de la pasarela Lightify en ${host} (puerto 4000): compruebe su dirección, su alimentación y la red.`,
  };
}

/** Widget toast: lights switched on or off. */
export function switchedMessage(on, count) {
  const one = count === 1;
  return on
    ? {
        en: `${count} ${one ? 'light' : 'lights'} switched on`,
        fr: `${count} ${one ? 'ampoule allumée' : 'ampoules allumées'}`,
        de: `${count} ${one ? 'Lampe' : 'Lampen'} eingeschaltet`,
        es: `${count} ${one ? 'luz encendida' : 'luces encendidas'}`,
      }
    : {
        en: `${count} ${one ? 'light' : 'lights'} switched off`,
        fr: `${count} ${one ? 'ampoule éteinte' : 'ampoules éteintes'}`,
        de: `${count} ${one ? 'Lampe' : 'Lampen'} ausgeschaltet`,
        es: `${count} ${one ? 'luz apagada' : 'luces apagadas'}`,
      };
}
