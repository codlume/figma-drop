# Changelog

## [0.5.0](https://github.com/codlume/figma-drop/compare/v0.4.0...v0.5.0) (2026-12-21)


### Features

* **desktop:** restyle detail pane, viewer and dialogs to match voice ([#45](https://github.com/codlume/figma-drop/issues/45)) ([89bafe4](https://github.com/codlume/figma-drop/commit/89bafe408f3a38a9622c55eacb054553d1b95e65))
* **desktop:** restyle shell, sidebar, library and update banner to match voice ([#46](https://github.com/codlume/figma-drop/issues/46)) ([7356b8c](https://github.com/codlume/figma-drop/commit/7356b8c6dc04b6c1bf193205af773171db29b839))

## [0.4.0](https://github.com/codlume/figma-drop/compare/v0.3.0...v0.4.0) (2026-12-21)


### Features

* **desktop:** add macOS auto-update from the Cloudflare R2 feed ([#41](https://github.com/codlume/figma-drop/issues/41)) ([abf3efe](https://github.com/codlume/figma-drop/commit/abf3efe58a1a8cba8088778c7db92255153959dd))

## [0.3.0](https://github.com/codlume/figma-drop/compare/v0.2.1...v0.3.0) (2026-12-19)


### Features

* **contract:** share the receiver's identity text ([#38](https://github.com/codlume/figma-drop/issues/38)) ([7b9e896](https://github.com/codlume/figma-drop/commit/7b9e89633961032dca57c67587fd64e6ccb12e6c))


### Bug Fixes

* **figma-plugin:** stop the export when another app holds port 3579 ([#39](https://github.com/codlume/figma-drop/issues/39)) ([7b78a3c](https://github.com/codlume/figma-drop/commit/7b78a3ca4774e445d88924de7db13e1838c5dd3e))
* **renderer:** close the image viewer natively so focus never drops to the body ([#36](https://github.com/codlume/figma-drop/issues/36)) ([6e47269](https://github.com/codlume/figma-drop/commit/6e4726962bc85a41a6c98aa5c1439bec77b90a91))


### Performance Improvements

* **contract:** check an export without copying its unknown keys ([#31](https://github.com/codlume/figma-drop/issues/31)) ([e32e8f4](https://github.com/codlume/figma-drop/commit/e32e8f418b8f5a9badee5abc6e9bb91398363983))
* speed up ingest, snapshots, and plugin export ([#33](https://github.com/codlume/figma-drop/issues/33)) ([566d1a4](https://github.com/codlume/figma-drop/commit/566d1a41690ea91a62582871a0312319a8e3fa45))

## [0.2.1](https://github.com/codlume/figma-drop/compare/v0.2.0...v0.2.1) (2026-11-09)


### Performance Improvements

* **library:** scan the library with bounded concurrency ([#25](https://github.com/codlume/figma-drop/issues/25)) ([e2e3042](https://github.com/codlume/figma-drop/commit/e2e304251aa871e5750309b51eab6710cf4640ec))

## [0.2.0](https://github.com/codlume/figma-drop/compare/v0.1.1...v0.2.0) (2026-11-08)


### Features

* **release:** ship the desktop app as a notarized drag-to-install DMG ([#21](https://github.com/codlume/figma-drop/issues/21)) ([12f8076](https://github.com/codlume/figma-drop/commit/12f8076aebe531ac1fb4921f1c0787d9a55c2691))


### Bug Fixes

* **release:** expect a bundle's entitlements on its main executable ([#23](https://github.com/codlume/figma-drop/issues/23)) ([3cff227](https://github.com/codlume/figma-drop/commit/3cff227d3bf9cd742bfc7d6acc65fa7855114205))

## [0.1.1](https://github.com/codlume/figma-drop/compare/v0.1.0...v0.1.1) (2026-11-08)


### Bug Fixes

* **release:** retry stapling when Apple's ticket service fails ([#19](https://github.com/codlume/figma-drop/issues/19)) ([76a7fd6](https://github.com/codlume/figma-drop/commit/76a7fd65685d430c8ad8dddb74a7711f590aa551))

## 0.1.0 (2026-11-08)


### Features

* **desktop:** add the local unsigned app build and integrated proofs ([#11](https://github.com/codlume/figma-drop/issues/11)) ([a50c7f7](https://github.com/codlume/figma-drop/commit/a50c7f7784c79e9f5eaebbd58b229c1fca002836))
* **figma-plugin:** add the development plugin ([#8](https://github.com/codlume/figma-drop/issues/8)) ([5104e8e](https://github.com/codlume/figma-drop/commit/5104e8ee49249b01278edaca83d87074d1b85886))
* **ingest:** add the local export receiver ([#6](https://github.com/codlume/figma-drop/issues/6)) ([94a26ee](https://github.com/codlume/figma-drop/commit/94a26eed7fae0928a1ec6c019f70bfc2dd75385f))
* **library:** add the durable export library ([#4](https://github.com/codlume/figma-drop/issues/4)) ([df590ae](https://github.com/codlume/figma-drop/commit/df590ae3c6763ed8f444f5e69358be942c5fca9a))
* **release:** add the release workflow for the desktop app and plugin ([#15](https://github.com/codlume/figma-drop/issues/15)) ([ce3d514](https://github.com/codlume/figma-drop/commit/ce3d5143dcac9a42f16529f2f3a6d62beb749d4e))
* **release:** sign and notarize the desktop app with Developer ID ([#18](https://github.com/codlume/figma-drop/issues/18)) ([f361ae6](https://github.com/codlume/figma-drop/commit/f361ae6930d059adc8778f00b13f133bf31f80ba))
* **renderer:** add the export library UI ([#9](https://github.com/codlume/figma-drop/issues/9)) ([be32028](https://github.com/codlume/figma-drop/commit/be320289ad9053e5ed6bdd54c2eda68cf18c846a))
* **renderer:** larger grid cards and a zoomable image viewer ([#13](https://github.com/codlume/figma-drop/issues/13)) ([f9f8209](https://github.com/codlume/figma-drop/commit/f9f8209b814c878063d11be080b915710c908b55))


### Bug Fixes

* **desktop:** report the switch position on a failed receiver status ([#7](https://github.com/codlume/figma-drop/issues/7)) ([34353da](https://github.com/codlume/figma-drop/commit/34353da57291edd9c3bea31d972bb18eccf43fdb))
