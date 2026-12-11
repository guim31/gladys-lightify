# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-11

### Added

- Osram Lightify lights, strips, panels and plugs in Gladys through the Lightify
  gateway, on the local network (TCP port 4000), without the closed Osram cloud:
  on/off, brightness, white temperature in kelvin and color, according to each
  model.
- Lightify groups as Gladys devices (all of them, or only the ones listed), one
  command for all their lights.
- States read from the gateway at a chosen interval (5 seconds to 1 minute),
  only the changes sent to Gladys; a light out of reach shows off.
- Scene triggers "Lightify light out of reach" and "Lightify light back in
  reach".
- Scene action "Fade a Lightify light": a brightness reached over up to an
  hour, with an optional white temperature (wake-up light).
- Dashboard widget "Lightify lights": the lights of a group, those out of reach
  first, with "All on" and "All off" buttons.
- "Test the connection" action, configurable transition, names in English,
  French, German or Spanish, documentation in the four languages.

[Unreleased]: https://github.com/guim31/gladys-lightify/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-lightify/releases/tag/v1.0.0
