# Osram Lightify

Your Osram Lightify bulbs, strips, panels and plugs in Gladys, through the
Lightify gateway on your own network: on/off, brightness, white temperature and
color, for each light and for each Lightify group.

Osram closed the Lightify cloud, but the gateway still answers on the local
network (TCP port 4000): that is what this integration uses. No account, no
internet.

> **Developed without the hardware: feedback welcome.** The integration was
> written from the protocol of Home Assistant's `osramlightify` integration and
> tested against a fake gateway that replays the answers of a real one. If
> something behaves differently with your gateway, please open an issue:
> https://github.com/guim31/gladys-lightify/issues

This integration is not affiliated with Osram, Ledvance or Lightify.

## Requirements

- A Lightify gateway (the Wi-Fi hub), already set up with the Lightify app while
  it still worked, with its lights paired. Lights and groups are read from the
  gateway: they cannot be paired from Gladys.
- The gateway on the same network as Gladys, with a fixed IP address (a DHCP
  reservation in your router).
- Gladys 5.1 or later.

## Installation

1. In Gladys, open **Integrations → Install from GitHub**.
2. Enter `https://github.com/guim31/gladys-lightify`.
3. Open the integration's configuration, enter the gateway address and save.
4. In the **Discover** tab, add the lights and groups you want.

## Configuration

### The gateway

- **Gateway address**: the IP address (or host name) of the gateway, for
  example `192.168.1.60`. The port is always 4000.
- **Reading interval**: the gateway does not report changes by itself (a light
  switched in another app, a light out of reach): Gladys reads every light at
  this interval, in a single request. Every 10 seconds by default.

### Groups and transitions

- **Import the groups**: one Gladys device per Lightify group, which switches
  all its lights with one command. On by default.
- **Groups to import**: names or numbers separated by commas, for example
  `Living room, 3`. Empty: every group.
- **Transition**: how long the brightness, color and temperature changes sent
  by Gladys last (none, 0.5 s to 5 s). On and off are always immediate.
- **Language of the device names**: the language of the feature names, and of
  the names given to lights and groups without a name in the gateway.

## Devices

Each light gets the features it supports:

| Light                          | Features                                    |
| ------------------------------ | ------------------------------------------- |
| Fixed white (dimmable)         | Light, Brightness                           |
| Tunable white                  | Light, Brightness, Color temperature        |
| Color (RGB)                    | Light, Brightness, Color                    |
| Color and tunable white (RGBW) | Light, Brightness, Color temperature, Color |
| Lightify plug                  | Plug                                        |
| Group                          | what its lights can do, together            |

The color temperature is in kelvin, within the range of the light (2700 to
6500 K for a tunable white, 1900 to 6500 K for an RGBW light). A group is on
when one of its lights is on, and shows the values of its first light on.

Lightify motion sensors, contact sensors and wall switches are left out: the
gateway does not report their events.

A light the gateway can no longer reach (switched off at the wall, unplugged)
shows **off** in Gladys until it answers again.

## Scenes

### Triggers

- **Lightify light out of reach**: the gateway lost a light. Filter: **Light**
  (empty: any light). Variable: **Light name**.
- **Lightify light back in reach**: a light the gateway had lost answers again.
  Same filter and variable.

For example: when the hall light comes back after a power cut, switch it off.

### Action

**Fade a Lightify light** brings a light or a group to a brightness over a long
fade, which the usual Gladys actions cannot do:

- **Light or group**: the light or the group.
- **Brightness (%)**: the brightness to reach; 0 switches the light off at the
  end of the fade.
- **Fade (seconds)**: up to 3600 (one hour). Empty: at once.
- **White temperature (K)**: 1900 to 6500, for tunable white lights, set at the
  start. Empty: unchanged.

A light that is off starts from 1 %: a 30-minute wake-up light is a
brightness of 100 with a fade of 1800.

## Dashboard widget

The **Lightify lights** widget shows the lights of a group at a glance, those
out of reach first, then those on (with their brightness), then those off, and
two buttons, **All on** and **All off**.

- **Group or light**: a Lightify group or light. Empty: every light of the
  gateway.
- **Show the lights**: the list of the lights.
- **Show the buttons**: the two buttons.

## Test the connection

The **Test the connection** action reads the gateway and tells how many lights
it holds, how many are in reach, how many groups, and how many sensors or
switches were left out.

## Limits

- The gateway does not push its changes: a light switched in another app shows
  in Gladys at the next reading (10 seconds by default).
- Lightify scenes, sensors and wall switches are not supported.
- Lights cannot be paired, renamed or grouped from Gladys: the Lightify app did
  it, and the gateway keeps it.
- Group numbers come from the gateway: a group deleted and created again is a
  new Gladys device.
- The gateway accepts few connections at a time: keep one program reading it.

## Troubleshooting

- **"The Lightify gateway does not answer"**: check the address, that the
  gateway is powered (its LED), and that Gladys reaches it (same network, no
  guest Wi-Fi).
- **A light always shows off**: the gateway no longer reaches it; check its
  power, or bring it closer to another Lightify light.
- **A light shows the wrong state for a few seconds**: the next reading
  corrects it.

## Credits

- The protocol comes from
  [python-lightify](https://github.com/tfriedel/python-lightify) (Apache-2.0,
  Mikael Magnusson, Thomas Friedel and contributors), the library of Home
  Assistant's `osramlightify` integration, and the answers of a real gateway
  replayed by the tests come from
  [node-lightify](https://github.com/rainlake/node-lightify) (MIT, Timon
  Reinhard and contributors).
- Osram and Lightify are trademarks of their owners; this integration is not
  affiliated with Osram.
