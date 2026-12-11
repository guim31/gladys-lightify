# Osram Lightify for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com)
that drives Osram Lightify bulbs, strips, panels, plugs and groups through the
Lightify gateway, **on the local network** (TCP port 4000). Osram closed the
Lightify cloud; the gateway still answers locally, and that is all this
integration needs: no account, no internet.

> **Developed without the hardware: feedback welcome.** The integration follows
> the protocol of Home Assistant's `osramlightify` integration and is tested
> against a fake gateway that replays the answers of a real one. Please report
> anything that differs with your gateway in the
> [issues](https://github.com/guim31/gladys-lightify/issues).

## What it does

- One Gladys device per light: on/off, brightness, white temperature (kelvin,
  within the range of the model) and color, according to what the light does;
  a Lightify plug is a switch.
- One Gladys device per Lightify group (all of them, or only the ones listed),
  driving all its lights with one command.
- The gateway is read at a chosen interval (5 seconds to 1 minute, 10 seconds by
  default), in one request; only the changes reach Gladys. A light the gateway
  no longer reaches (switched off at the wall) shows off.
- Scene triggers when a light goes out of reach and comes back.
- Scene action "Fade a Lightify light": a brightness reached over up to an
  hour, with an optional white temperature (a wake-up light).
- Dashboard widget: the lights of a group, those out of reach first, with
  "All on" and "All off" buttons.
- Everything in English, French, German and Spanish.

## Requirements

- A Lightify gateway, set up with the Lightify app while it still worked, its
  lights paired, on the same network as Gladys with a fixed IP address.
- Gladys 5.1 or later.

## Installation

In Gladys, **Integrations → Install from GitHub**, then enter
`https://github.com/guim31/gladys-lightify`. Enter the gateway address in the
configuration, then add the lights and groups from the **Discover** tab. The
full guide: [docs/en.md](docs/en.md) (also in [French](docs/fr.md),
[German](docs/de.md) and [Spanish](docs/es.md)).

## Limits

- The gateway does not push its changes: what another app switches shows at the
  next reading.
- Lightify scenes, motion and contact sensors, and wall switches are not
  supported (the gateway does not report their events).
- Lights cannot be paired, renamed or grouped from Gladys.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
```

The tests run the integration against the SDK's fake Gladys and a fake gateway
on 127.0.0.1 (`test/helpers/fakeGateway.js`). Its lights and groups start as
those of a real gateway, and `test/protocol.test.js` checks its encoder byte for
byte against the captured answers
(`test/fixtures/lightify/gateway-frames.json`).

## Credits

- The protocol follows
  [python-lightify](https://github.com/tfriedel/python-lightify) (Apache 2.0,
  Mikael Magnusson, Thomas Friedel and contributors), the library of the
  [Home Assistant Osram Lightify integration](https://www.home-assistant.io/integrations/osramlightify/)
  (Apache 2.0).
- The answers of a real gateway used as fixtures come from the tests of
  [node-lightify](https://github.com/rainlake/node-lightify) (MIT, Timon
  Reinhard and contributors), with the MAC addresses replaced.
- Cover: the Osram logo from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Osram_Logo.svg)
  (public domain, a trademark of its owner), in white.
- Built on the official
  [integration template](https://github.com/GladysAssistant/integration-template-js)
  and [SDK](https://github.com/GladysAssistant/integration-sdk-js).

This integration is not affiliated with Osram, Ledvance or Lightify. Osram and
Lightify are trademarks of their owners.

## License

[Apache 2.0](LICENSE)
