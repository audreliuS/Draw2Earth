# Draw2Earth · Attribution & licensing

Project-specific code, tests and original documentation are distributed under the [MIT License](LICENSE). The following data and assets retain their respective terms. Keep their notices when redistributing the app.

| Component | Source and terms |
|---|---|
| [turkey.json](dist/turkey.json) | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). This subset is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). It includes sample ways from Croatia and the Netherlands. See [source snapshots and transformations](turkey.md). |
| [index.bin](dist/index.bin) | The compiled database includes OpenStreetMap-derived features. Distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [Rebuild from the included datasets](tools/index.mjs) with Node.js. |
| [world.json](dist/world.json), [land.json](dist/land.json) | Made with [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/), public domain. [Processing notes](world.md). |
| [day.jpg](dist/day.jpg), [night.jpg](dist/night.jpg) | Renamed copies of earth-blue-marble.jpg and earth-night.jpg from the [three-globe examples](https://github.com/vasturiano/three-globe/tree/master/example/img). Copyright (c) 2019 Vasco Asturiano. [Upstream MIT license](dist/three-globe-LICENSE.txt). |
| [extra.json](dist/extra.json) | Coarse outlines computed from the Blue Marble texture and Natural Earth reference polygons by [satellite.py](tools/satellite.py). Retain the [texture notice](dist/three-globe-LICENSE.txt). |
| [Manrope](dist/manrope.ttf) | Copyright 2018 The Manrope Project Authors. [SIL Open Font License 1.1](dist/manrope.txt). |
| [Lucide icons](dist/icons.svg) | Lucide contributors and Feather authors. [License and notice](dist/lucide.txt). |

No third-party basemap tiles or Google Maps imagery are bundled. Consult the [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/), [FOSSGIS routing usage policy](https://routing.openstreetmap.de/about.html) and [Google Maps URLs documentation](https://developers.google.com/maps/documentation/urls/get-started) before deployment. Supply suitable map and routing infrastructure for higher traffic.

The app’s similarity scores quantify outline resemblance. They do not establish legal access, safe passage, identity or navigability.
