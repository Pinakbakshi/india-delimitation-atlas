# India Delimitation Atlas

An interactive, dark-mode geospatial explorer for comparing India's current Lok Sabha allocation with the November 30, 2026 proposed 50% expansion and a population-scaled counterfactual.

## Status and interpretation

- The three scenario totals and state/UT seat allocations are transcribed from PRS Legislative Research's Table 1 for the Constitution (132nd Amendment) Bill, 2026 / Delimitation (Second) Bill, 2026.
- The bills were **introduced on 30 November 2026**. They are not treated as enacted law by this project.
- The population scenario uses the PRS comparison scaled to 824 seats. The state-wise rounded values sum to **821**, as PRS explains.
- The map uses generalized state/UT outlines bundled in `data/india-states.geojson` as the clipping mask for synthetic constituency cells. No DataMeet constituency data is fetched.
- Each scenario now renders its own synthetic constituency polygons; see the interpretation warning below.
- The population field in the inspector is an approximate reverse-derivation from PRS's rounded over/under-representation percentages, normalized to its stated 1,436 million national projection. These are indicative estimates, not a direct transcription of the National Commission on Population state table and not 2027 census counts.

## Simulated constituency geometry (new)

The map now generates a distinct polygon layer for each of the three seat-allocation scenarios without calling DataMeet or another external constituency-boundary API:

- **Current baseline (543):** 543 synthetic cells, partitioned within each state/UT outline.
- **50% expansion (824):** 824 synthetic cells using the proposal seat count for each state/UT.
- **Population-scaled scenario (821):** 821 synthetic cells using the population-scaled state/UT allocation.

The cells are generated deterministically with a seeded spatial-site sampler, Delaunay/Voronoi partitioning, and polygon clipping against the bundled state/UT outlines. Click a cell to inspect its simulated ID, state, and seat number. The constituency-label switch turns cell labels on and off; the parliamentary-boundary switch controls the simulated boundary lines.

**Interpretation warning:** these are geometric visualisations, not forecasts of legally adopted boundaries. The bundled state outlines are generalized, and the algorithm does not use assembly constituency polygons, district boundaries, census enumeration blocks, ward boundaries, polling-station data, or constituency-level population. In particular, the population scenario applies the state-level seat totals from the source table but uses the same geographic partition proxy inside each state; it is not population-balanced at constituency level. It does not enforce compactness, contiguity across islands, reserved-seat rules, district integrity, or local administrative constraints. Use it to explore the scale and spatial texture of possible seat expansion, not to infer actual future constituency borders.

The algorithm is deterministic: the same repository data and scenario produce the same cell IDs and geometry. D3 Delaunay and Turf.js are loaded from public CDNs at runtime.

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
2. **Bundled generalized state/UT outlines** — `data/india-states.geojson`, used only as clipping masks for the synthetic geometry. These are not detailed legal boundary data.
4. Basemap: OpenFreeMap Dark style, using OpenMapTiles and OpenStreetMap data (attribution is displayed by MapLibre). The public OpenFreeMap style does not require an API key. MapLibre GL JS is loaded from a public CDN. The app calculates approximate polygon areas locally and does not require Turf.js.

## Known limitations

- The app has a three-scenario synthetic constituency map, state-level seat comparison, clickable generated cell IDs, search/geocoding, CSV export and map pitch.
- The synthetic polygons are illustrative Voronoi partitions, not legal or demographic predictions. A defensible delimitation simulation needs current district/assembly/ward boundaries, sub-state population data, and explicit constraints for contiguity, compactness, district integrity and reserved constituencies.
- The population-density shading is an approximate state-level population-density proxy, not city- or ward-level density.
- Some external datasets may move or change. For reproducible production, pin and vendor the required GeoJSON assets into `data/` after validating geometry and licence.

## Licence

Application source: MIT. Third-party geospatial data retains its own licence and attribution terms; see Data sources above.


Deployment note: GitHub Pages is configured to publish this repository through the GitHub Actions workflow.

## Portfolio context

This repository is an interactive scenario-exploration and data-visualisation project. Its synthetic constituency polygons are explanatory geometry only, not official boundaries, legal forecasts or population-balanced constituency proposals. See the source notes and interpretation warnings above before drawing conclusions from the map.
