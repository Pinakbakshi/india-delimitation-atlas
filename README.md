# India Delimitation Atlas

An interactive, dark-mode, 3D-tilted geospatial explorer for comparing India's current Lok Sabha allocation with the November 30, 2026 proposed 50% expansion and a population-scaled counterfactual.

## Status and interpretation

- The three scenario totals and state/UT seat allocations are transcribed from PRS Legislative Research's Table 1 for the Constitution (132nd Amendment) Bill, 2026 / Delimitation (Second) Bill, 2026.
- The bills were **introduced on 30 November 2026**. They are not treated as enacted law by this project.
- The population scenario uses the PRS comparison scaled to 824 seats. The state-wise rounded values sum to **821**, as PRS explains.
- The map uses historical parliamentary constituency geometries from the DataMeet community dataset (`pc_14.geojson`, 2014 collection). Its source documentation warns that some state boundaries are pre-delimitation, some geometries are shifted, and some names are incorrect or missing. It is not an authoritative 2026 legal boundary service.
- The 50% and population-based alternatives render **synthetic, seeded Voronoi cells clipped to state polygons**. Cell counts follow the PRS state/UT seat allocations, but their locations are not population-weighted and they are not official or legally determined boundaries. Historical PC lines remain as a faint reference layer.
- The population field in the inspector is an approximate reverse-derivation from PRS's rounded over/under-representation percentages, normalized to its stated 1,436 million national projection. These are indicative estimates, not a direct transcription of the National Commission on Population state table and not 2027 census counts.
- Assembly constituency layer is wired to DataMeet's historical assembly constituency geometry file as a supplementary boundary layer; it is off by default.

## Run locally

This is a static site. Open `index.html` through a local HTTP server (not `file://`):

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## Deploy to GitHub Pages

1. In repository Settings → Pages, set the source to **GitHub Actions**.
2. Push to `main`; `.github/workflows/pages.yml` builds and deploys the static site.
3. The site will be available at `https://<your-github-username>.github.io/india-delimitation-atlas/`.

## Data sources and attribution

1. **PRS Legislative Research** — [The Delimitation (Second) Bill, 2026](https://prsindia.org/billtrack/the-delimitation-second-bill-2026), especially Table 1 and explanatory notes. PRS attributes 2027 population projections to the National Commission on Population, Ministry of Health and Family Welfare, *Population Projections for India and States 2011–2036* (July 2020).
2. **DataMeet Community Maps Project** — [Parliamentary constituency dataset documentation](https://github.com/datameet/maps/tree/master/website/docs/parliamentary-constituencies) and [source GeoJSON](https://github.com/datameet/maps/blob/master/website/docs/data/geojson/pc_14.geojson). The dataset is shared under Creative Commons Attribution 2.5 India; retain attribution and source caveats.
3. **DataMeet Community Maps Project** — [Assembly constituency dataset documentation](https://github.com/datameet/maps/tree/master/website/docs/assembly-constituencies) and [source GeoJSON](https://github.com/datameet/maps/blob/master/website/docs/data/geojson/ac.geojson).
4. Basemap: OpenFreeMap Dark style, using OpenMapTiles and OpenStreetMap data (attribution is displayed by MapLibre). The public OpenFreeMap style does not require an API key. MapLibre GL JS and Turf.js are loaded from public CDNs.

## Known limitations

- The app has state-level scenario selector, state-level seat comparison, synthetic clickable Voronoi cells for both proposed scenarios, search/geocoding, CSV export, 3D map pitch/extrusions and a historical parliamentary constituency boundary overlay.
- Synthetic cells are visual subdivisions only, not official or population-balanced constituencies. A defensible population-balanced delimitation needs district/ward census microdata, administrative constraints and a validated allocation algorithm.
- The population-density shading is an approximate state-level population-density proxy, not city- or ward-level density.
- Some external datasets may move or change. For reproducible production, pin and vendor the required GeoJSON assets into `data/` after validating geometry and licence.

## Licence

Application source: MIT. Third-party geospatial data retains its own licence and attribution terms; see Data sources above.


Deployment note: GitHub Pages is configured to publish this repository through the GitHub Actions workflow.
