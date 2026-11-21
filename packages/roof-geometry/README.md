# @roofit/roof-geometry

Katuse geomeetria: projektsioon, katusemudel, tahkude mõõdud, servad, vihmaveesüsteem, takistused ja paneelide paigutus. **Puhas TypeScript, ilma I/O-ta, deterministlik.** Omanik on BE-geomeetria (BE-5). BE-API kasutab paketti BE-6-s.

Mõisted ja reeglid: [docs/domain/roof-measurements.md](../../docs/domain/roof-measurements.md). Andmeallikas: [ADR 0001](../../docs/decisions/0001-roof-data-source.md).

## Koordinaadid

- Kõik arvutused toimuvad **EPSG:3301** (L-EST97) meetrites: `x` = ida, `y` = põhi.
- API kasutab GeoJSON-it WGS84-s `[lon, lat]`.
- `Vec3.z` on **kõrgus maapinnast** meetrites. Absoluutne maapinna kõrgus (EH2000) on `RoofModel.groundZ`.
- Rõngad (`vertices`, `footprint`) on **avatud** (esimest tippu lõpus ei korrata) ja ülaltvaates **vastupäeva**. GeoJSON-i väljund on suletud ja samuti vastupäeva (RFC 7946).

## Avalik API

### Tüübid (BE-5.1)

| Tüüp | Tähendus |
|---|---|
| `Vec3`, `Vec2` | punkt EPSG:3301 meetrites (`z` maapinnast) |
| `RoofModel` | ühe hoone katuse sisend: `facets`, `obstacles`, `footprint`, `groundZ`, `source` |
| `RoofFacetInput` | tahk: `id`, `vertices: Vec3[]` |
| `RoofObstacleInput` | takistus: `id`, `type` (lepingu `ObstacleType`), `footprint`, `heightM` |
| `RoofModelSource` | `provider` (nt `fixture`, `lod2-ee`), `quality` (`high` / `medium` / `low`), `capturedAt` |
| `GeoJsonPolygon`, `Position`, `ObstacleType`, `DataSource` | lepingu tüübid (`@roofit/contracts`), re-eksporditud |

### Projektsioon (BE-5.1)

| Funktsioon | Tähendus |
|---|---|
| `toLocal([lon, lat]) → { x, y }` | WGS84 → EPSG:3301 |
| `toWgs84({ x, y }) → [lon, lat]` | EPSG:3301 → WGS84 |
| `EPSG_3301` | proj4 definitsioon |

Täpsus: edasi-tagasi teisenduse viga < 1 mm. Tulemus klapib sõltumatu EPSG 9802 (Lambert 2SP) valemiga < 1 mm piires (`test/projection.test.ts`). Mittelõplik sisend (`NaN`, `Infinity`) annab `RangeError`.

### GeoJSON (BE-5.1)

| Funktsioon | Tähendus |
|---|---|
| `ringToGeoJson(ring)` | kohalik avatud rõngas → WGS84 `GeoJsonPolygon` (suletud, vastupäeva) |
| `geoJsonToRing(polygon, z = 0)` | `GeoJsonPolygon` välimine rõngas → kohalik avatud rõngas (augud jäetakse välja) |
| `facetToGeoJson(vertices)` | tahk → `{ polygon, vertexHeightsM }`. `vertexHeightsM` vastab lepingu väljale `Facet.vertexHeightsM` (CC-1): üks kõrgus suletud rõnga iga positsiooni kohta, samas järjekorras |
| `signedArea2`, `isCounterClockwise`, `ensureCounterClockwise`, `openRing` | rõnga abifunktsioonid |
| `polygonAreaM2(points)` | plaanipindala `[x, y]` paaridest (0.2 karkassist) |

### Tulekul

`measureRoof(model, rules?)` (BE-5.2–5.5), `layoutPanels(...)` (BE-5.7), adapter `lod2-ee` (BE-5.6).

## Käsud

```bash
pnpm --filter @roofit/roof-geometry test
pnpm --filter @roofit/roof-geometry lint
pnpm --filter @roofit/roof-geometry typecheck
pnpm --filter @roofit/roof-geometry build
```
