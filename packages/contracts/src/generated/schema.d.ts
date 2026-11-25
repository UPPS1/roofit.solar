// GENERATED — do not edit. Run `pnpm contract:gen`.
export interface paths {
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Elutukse */
        get: operations["getHealth"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/addresses/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Aadressi automaatne täitmine */
        get: operations["searchAddresses"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/buildings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Hooned punkti lähedal (hoone kinnitamiseks kaardil) */
        get: operations["findBuildings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/buildings/{buildingId}/roof": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Hoone katuse eelvaade enne päringut (mõõdud, 3D, vaikepaigutus), midagi ei salvestata (CC-5) */
        get: operations["getBuildingRoof"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/buildings/{buildingId}/layout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Arvuta hoone paneelide paigutus teiste parameetritega, midagi ei salvestata (CC-5) */
        post: operations["previewBuildingLayout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/buildings/{buildingId}/refinements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Hoone AI-ülevaatused katuse eelvaates (CC-8), uusim esimesena
         * @description Sama AI-agent kui CC-6, aga hoone kinnitamise sammus enne päringut. Varjurežiim: ettepanekud ei
         *     muuda mõõtmist ega paigutust. `measurementId` on siin ülevaatuse enda id (mõõtmine arvutati
         *     eelvaate jaoks ega ole salvestatud).
         *
         */
        get: operations["listBuildingRefinements"];
        put?: never;
        /**
         * Käivita hoone AI-ülevaatus katuse eelvaates (CC-8)
         * @description Kui hoonel on viimase 30 päeva jooksul lõpetatud või praegu käiv ülevaatus, tagastatakse see ja uut
         *     ei alustata (iga ülevaatus maksab). Piirangud: käivitusi IP kohta tunnis ja päevas kokku.
         *
         */
        post: operations["startBuildingRefinement"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/buildings/{buildingId}/photos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Kliendi fotod katusest hoone sammus, enne päringut (CC-9)
         * @description Sama mis `uploadRoofPhotos`, aga hoone kinnitamise sammus enne 3D-mudeli nägemist: AI-ülevaade
         *     (`startBuildingRefinement` koos `photoIds`-iga) kasutab neid kohe. Fotod seotakse päringuga, kui
         *     `CreateRoofRequest.photoIds` need saadab; siduta fotod kustutatakse 7 päeva pärast.
         *
         */
        post: operations["uploadBuildingPhotos"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/roof-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Kliendi päring (käivitab asünkroonse mõõtmise) */
        post: operations["createRoofRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/roof-requests/{requestId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Päringu olek ja kokkuvõte kliendile
         * @description Ei tagasta kontaktandmeid ega täit mõõtmist. `summary` on null, kui mõõtmine pole valmis või PUBLIC_SUMMARY_ENABLED=false. `roofView` (CC-4) annab kliendi 3D-vaate jaoks katuse kuju ja paneelide paigutuse samadel tingimustel kui `summary`.
         */
        get: operations["getRoofRequestPublic"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/roof-requests/{requestId}/photos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Kliendi fotod katusest AI-agendile (vabatahtlik, CC-7)
         * @description Klient võib staatuse lehel lisada kuni 10 fotot oma katusest (kokku päringu kohta). AI-agent
         *     (CC-6) kasutab neid lisatõendina; töötaja näeb neid admin-vaates. Fotod on isikuandmed:
         *     `consent` peab olema `true`. Server eemaldab metaandmed (sh EXIF GPS), vähendab foto
         *     pikema külje 1568 pikslini, salvestab JPEG-ina ja kustutab selle RETENTION_MONTHS kuu pärast.
         *     Ühes päringus 1–10 faili, igaüks kuni 10 MB (JPEG, PNG, WebP, HEIC/HEIF). HEIC-i teisendab
         *     brauser enne saatmist JPEG-iks, kui oskab; kui server HEIC-faili avada ei oska, vastab ta 415.
         *     AI_REFINEMENT=auto korral käivitub pärast üleslaadimist AI-täpsustus (kui mõõtmine on valmis).
         *
         */
        post: operations["uploadRoofPhotos"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Paneelitooted */
        get: operations["listProducts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["login"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getMe"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roof-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listRoofRequests"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roof-requests/{requestId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getRoofRequest"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["updateRoofRequest"];
        trace?: never;
    };
    "/v1/admin/roof-requests/{requestId}/remeasure": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Käivita mõõtmine uuesti */
        post: operations["remeasureRoofRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roof-requests/{requestId}/layout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Arvuta paneelide paigutus uute parameetritega (salvestatakse kehtivaks) */
        post: operations["recomputeLayout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roof-requests/{requestId}/refinements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * AI-agendi täpsustused (CC-6), uusim esimesena
         * @description AI-agent võrdleb automaatset mõõtmist ortofotoga ja teeb ettepanekuid (puuduvad takistused,
         *     tahud, mis fotoga ei klapi). Varjurežiim: ettepanekud ei muuda mõõtmist ega paigutust.
         *
         */
        get: operations["listRoofRefinements"];
        put?: never;
        /** Käivita AI-agendi täpsustus uusima mõõtmise kohta (CC-6) */
        post: operations["startRoofRefinement"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roof-requests/{requestId}/photos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Kliendi fotod (CC-7), vanim esimesena */
        get: operations["listRoofPhotos"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roof-requests/{requestId}/photos/{photoId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Kliendi foto pilt (JPEG, CC-7) */
        get: operations["getRoofPhotoContent"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roof-requests/{requestId}/oblique-photos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Kaldaerofotod seinte kaupa (CC-11, roadmap A)
         * @description Maa- ja Ruumiameti kaldaerofotod (Fotoladu), mis näitavad päringu maja seinu (ADR 0004).
         *     Leitakse pärast mõõtmist (`OBLIQUE_PHOTOS=1`) ja salvestatakse koos päringuga. Kuni 4 fotol
         *     (üks iga suuna kohta) on maja väljalõige, kaamera asend ja LOD2 katuse joonis väljalõikel.
         *     Fotosid näeb ainult Roofiti töötaja; iga pildi juures on viide `credit`.
         *     Pole veel otsitud või midagi ei leitud → `items` ja `walls` on tühjad.
         *
         */
        get: operations["listObliquePhotos"];
        put?: never;
        /**
         * Otsi kaldaerofotod uuesti (CC-11)
         * @description Järjekorrastab töö `find-oblique` ka siis, kui salvestatud tulemus on alla 30 päeva vana.
         *     Admini parandatud asendid lähevad kaotsi (fotod leitakse uuesti).
         *
         */
        post: operations["refreshObliquePhotos"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roof-requests/{requestId}/oblique-photos/{obliquePhotoId}/crop": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Maja väljalõige kaldaerofotolt (JPEG, CC-11)
         * @description Pikslid vastavad `ObliquePhoto.crop` mõõtudele ja `outline` koordinaatidele.
         */
        get: operations["getObliqueCrop"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roof-requests/{requestId}/oblique-photos/{obliquePhotoId}/pose": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Paranda kaamera asendit klõpsudega (CC-11)
         * @description Admin valib joonisel katusenurga (`outline.points`) ja vajutab kohta, kus see nurk fotol
         *     tegelikult on. 4–5 punktiga arvutatakse asend, alates 6 punktist ka fookus. Vastus on uus joonis.
         *
         */
        post: operations["correctObliquePose"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/roof-requests/{requestId}/facade": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Fassaadi tulemus kliendile (CC-12)
         * @description Viimane salvestatud fassaadi lugemine. 404 `NO_FACADE`, kui seda pole veel tehtud.
         */
        get: operations["getFacadePublic"];
        put?: never;
        /**
         * Loe fassaad kliendi fotodelt (CC-12)
         * @description AI loeb kliendi fotodelt (ja A3: kaldaerofotode väljalõigetelt) seinte ja katuse värvi, aknad, uksed,
         *     räästa ja varikatused ning salvestab tulemuse. LOD2 katus ja paigutus ei muutu.
         *
         */
        post: operations["readFacadePublic"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roof-requests/{requestId}/facade": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Fassaadi tulemus (CC-12)
         * @description Viimane salvestatud fassaadi lugemine. 404 `NO_FACADE`, kui seda pole veel tehtud.
         */
        get: operations["getFacade"];
        put?: never;
        /**
         * Loe fassaad (CC-12, A3)
         * @description Nagu `readFacadePublic`, kuid töötajale: piisab ka ainult kaldaerofotode väljalõigetest (kliendi fotodeta).
         *
         */
        post: operations["readFacade"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        Problem: {
            /** @description URI või 'about:blank' */
            type: string;
            title: string;
            status: number;
            detail?: string;
            /** @description Masinloetav veakood, nt RATE_LIMITED, UPSTREAM_TIMEOUT, MEASUREMENT_IN_PROGRESS */
            code?: string;
            instance?: string;
        };
        ValidationProblem: components["schemas"]["Problem"] & {
            errors: {
                /** @description JSON-tee, nt contact.email */
                field: string;
                message: string;
            }[];
        };
        /** @description [lon, lat] WGS84 */
        Position: number[];
        GeoJsonPolygon: {
            /** @constant */
            type: "Polygon";
            coordinates: components["schemas"]["Position"][][];
        };
        GeoJsonLineString: {
            /** @constant */
            type: "LineString";
            coordinates: components["schemas"]["Position"][];
        };
        /**
         * @description queued → measuring → measured | needs_manual_review | failed.
         *     needs_manual_review: automaatika ei saanud usaldusväärset tulemust, päring läheb käsitsi mõõtmisse.
         *     failed: tehniline viga pärast korduskatseid (admin saab käivitada remeasure).
         *
         * @enum {string}
         */
        MeasurementStatus: "queued" | "measuring" | "measured" | "needs_manual_review" | "failed";
        /** @enum {string} */
        SalesStatus: "new" | "in_progress" | "quoted" | "closed";
        AddressSuggestion: {
            /** @description Allika aadressi ID (stabiilne) */
            id: string;
            /** @example Tamme tn 5, Tartu linn, Tartumaa */
            label: string;
            lat: number;
            lng: number;
        };
        BuildingCandidate: {
            id: string;
            footprint: components["schemas"]["GeoJsonPolygon"];
            areaM2: number;
            /** @description Kaugus aadressipunktist (0, kui punkt on hoone sees) */
            distanceM: number;
            containsAddressPoint: boolean;
        };
        Contact: {
            name: string;
            /** Format: email */
            email: string;
            phone?: string | null;
        };
        Consent: {
            /** @constant */
            accepted: true;
            /**
             * @description Nõusolekuteksti versioon, mida klient nägi, nt privacy-2026-11
             * @example privacy-2026-11
             */
            textVersion: string;
        };
        CreateRoofRequest: {
            address: components["schemas"]["AddressSuggestion"];
            /** @description Kliendi kinnitatud hoone. null = klient ei leidnud hoonet kaardilt (läheb käsitsi mõõtmisse). */
            buildingId: string | null;
            contact: components["schemas"]["Contact"];
            notes?: string | null;
            consent: components["schemas"]["Consent"];
            /** @description Honeypot (UI-s peidetud). Inimene jätab tühjaks. Kui väli on täidetud, vastab server 202 võltsitud ID-ga ja ei salvesta midagi (vt BE-4.1). */
            website?: string;
            /** @description CC-9. Hoone sammus üles laaditud fotod (`uploadBuildingPhotos`), mis seotakse selle päringuga. */
            photoIds?: string[];
        };
        CreateRoofRequestResponse: {
            /** Format: uuid */
            id: string;
            /** @description Kliendi ligipääsutõend staatuse lehe jaoks. Näidatakse ainult üks kord. */
            publicToken: string;
            measurementStatus: components["schemas"]["MeasurementStatus"];
        };
        PublicRoofRequest: {
            /** Format: uuid */
            id: string;
            addressLabel: string;
            measurementStatus: components["schemas"]["MeasurementStatus"];
            /** Format: date-time */
            createdAt: string;
            summary: components["schemas"]["RoofSummary"] | null;
            /** @description Katuse kuju ja paneelide paigutus kliendi 3D-vaate jaoks (CC-4). null samadel tingimustel kui `summary`; puudub vanemate API-versioonide vastustes. */
            roofView?: components["schemas"]["PublicRoofView"] | null;
            /** @description Kliendi lisatud fotode arv (CC-7); puudub vanemate API-versioonide vastustes. */
            photoCount?: number;
        };
        /** @description Joonistamiseks vajalik osa mõõtmisest ja kehtivast paigutusest. Vihmaveesüsteem, hoiatused, takistused ja andmeallikas jäävad välja (need on Roofiti töötajale). */
        PublicRoofView: {
            footprint: components["schemas"]["GeoJsonPolygon"];
            facets: components["schemas"]["Facet"][];
            edges: components["schemas"]["Edge"][];
            panels: components["schemas"]["PlacedPanel"][];
            perFacet: components["schemas"]["FacetLayout"][];
        };
        RoofSummary: {
            roofAreaSlopedM2: number;
            usableAreaM2: number;
            panelCount: number;
            kwp: number;
            annualKwh: number;
        };
        RoofRequestListItem: {
            /** Format: uuid */
            id: string;
            addressLabel: string;
            contactName: string;
            /** Format: date-time */
            createdAt: string;
            measurementStatus: components["schemas"]["MeasurementStatus"];
            salesStatus: components["schemas"]["SalesStatus"];
            kwp: number | null;
        };
        RoofRequestList: {
            items: components["schemas"]["RoofRequestListItem"][];
            page: number;
            pageSize: number;
            total: number;
        };
        MeasurementError: {
            /** @enum {string} */
            code: "BUILDING_NOT_FOUND" | "NO_ROOF_DATA" | "PROVIDER_ERROR" | "GEOMETRY_INVALID" | "CUSTOMER_SKIPPED_BUILDING" | "INTERNAL_ERROR";
            message: string;
        };
        RoofRequestDetail: {
            /** Format: uuid */
            id: string;
            address: components["schemas"]["AddressSuggestion"];
            buildingId: string | null;
            contact: components["schemas"]["Contact"];
            notes: string | null;
            consent: {
                /** Format: date-time */
                acceptedAt: string;
                textVersion: string;
            };
            measurementStatus: components["schemas"]["MeasurementStatus"];
            measurementError: components["schemas"]["MeasurementError"] | null;
            salesStatus: components["schemas"]["SalesStatus"];
            internalNotes: string | null;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
            measurement: components["schemas"]["RoofMeasurement"] | null;
            layout: components["schemas"]["PanelLayout"] | null;
        };
        UpdateRoofRequest: {
            salesStatus?: components["schemas"]["SalesStatus"];
            internalNotes?: string | null;
        };
        DataSource: {
            /** @description Allika ID, nt fixture, lod2-ee, google-solar */
            provider: string;
            /** @enum {string} */
            quality: "high" | "medium" | "low";
            /**
             * Format: date
             * @description Allika andmete kogumise kuupäev, kui teada
             */
            capturedAt?: string | null;
        };
        BuildingInfo: {
            footprint: components["schemas"]["GeoJsonPolygon"];
            eaveHeightM: number | null;
            ridgeHeightM: number | null;
            eaveHeightEstimated: boolean;
            /**
             * @description CC-16. Kust tulevad servade `overhangM` väärtused: `register` = ehitisregistri ehitisalune pind võrreldes
             *     katuse kontuuriga, `default` = tüüpilised räästad (roof-measurements.md §3.7). Fotodelt mõõdetud räästad
             *     on fassaadi tulemuses (`FacadeAppearance.eaves`) ja on nende ees.
             *
             * @enum {string}
             */
            overhangSource?: "register" | "default";
        };
        /** @enum {string} */
        Orientation: "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW" | "FLAT";
        Facet: {
            /** @example F1 */
            id: string;
            polygon: components["schemas"]["GeoJsonPolygon"];
            pitchDeg: number;
            azimuthDeg: number;
            orientation: components["schemas"]["Orientation"];
            areaPlanM2: number;
            areaSlopedM2: number;
            /** @description Valikuline (CC-1, v0.2.0). Iga `polygon.coordinates[0]` tipu kõrgus maapinnast meetrites,
             *     samas järjekorras ja sama pikkusega kui välimine rõngas (ka sulgev tipp). Kasutatakse 3D-vaates.
             *     Puudub, kui andmeallikas kõrgusi ei anna; siis joonistab FE katuse `pitchDeg` ja
             *     `building.eaveHeightM` põhjal või jätab 3D-vaate välja.
             *      */
            vertexHeightsM?: number[];
        };
        /** @enum {string} */
        EdgeType: "ridge" | "hip" | "valley" | "eave" | "rake" | "wall";
        Edge: {
            /** @example E1 */
            id: string;
            type: components["schemas"]["EdgeType"];
            line: components["schemas"]["GeoJsonLineString"];
            /** @description 3D-pikkus (kaldserva korral tegelik, mitte plaaniprojektsioon) */
            lengthM: number;
            facetIds: string[];
            /** @description CC-16. Räästa üleulatus selle serva all (ainult `eave` ja `rake`): horisontaalne kaugus katuse välisservast
             *     seinani, meetrites. LOD2 katuse kontuur on katuse välisserv, sein on selle võrra sees
             *     (roof-measurements.md §3.7). Katuse pindala ja servade pikkused seda ei muuda.
             *      */
            overhangM?: number;
        };
        /** @enum {string} */
        ObstacleType: "chimney" | "skylight" | "vent" | "dormer" | "other";
        Obstacle: {
            id: string;
            type: components["schemas"]["ObstacleType"];
            polygon: components["schemas"]["GeoJsonPolygon"];
            facetId: string | null;
            heightM: number | null;
        };
        EdgeLengths: {
            ridge: number;
            hip: number;
            valley: number;
            eave: number;
            rake: number;
            wall: number;
        };
        RoofTotals: {
            facetCount: number;
            areaPlanM2: number;
            areaSlopedM2: number;
            edgeLengthsM: components["schemas"]["EdgeLengths"];
        };
        GutterRun: {
            id: string;
            edgeIds: string[];
            lengthM: number;
            closedLoop: boolean;
            downpipes: number;
        };
        Drainage: {
            gutterLengthM: number;
            gutterRuns: components["schemas"]["GutterRun"][];
            insideCorners: number;
            outsideCorners: number;
            endCaps: number;
            outlets: number;
            downpipes: number;
            downpipeLengthM: number;
            rules: {
                maxGutterPerDownpipeM: number;
                defaultEaveHeightM: number;
            };
        };
        /** @enum {string} */
        WarningCode: "LOW_QUALITY_SOURCE" | "BUILDING_AMBIGUOUS" | "FLAT_ROOF" | "STEEP_FACET" | "SMALL_FACET" | "OBSTACLES_UNKNOWN" | "EAVE_HEIGHT_ESTIMATED" | "PARTIAL_COVERAGE" | "GEOMETRY_REPAIRED";
        Warning: {
            code: components["schemas"]["WarningCode"];
            message: string;
            facetId?: string | null;
        };
        /** @description CC-9. Fotod (`uploadBuildingPhotos`), mida agent näeb. Teiste fotodega alustatakse uus ülevaade. */
        StartBuildingRefinement: {
            photoIds?: string[];
        };
        /** @description Katuse eelvaade hoone kinnitamise sammus (CC-5). Arvutatakse iga kord uuesti, ei salvestata. */
        BuildingRoof: {
            buildingId: string;
            measurement: components["schemas"]["RoofMeasurement"];
            layout: components["schemas"]["PanelLayout"] | null;
        };
        RoofMeasurement: {
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            measuredAt: string;
            source: components["schemas"]["DataSource"];
            building: components["schemas"]["BuildingInfo"];
            facets: components["schemas"]["Facet"][];
            edges: components["schemas"]["Edge"][];
            obstacles: components["schemas"]["Obstacle"][];
            totals: components["schemas"]["RoofTotals"];
            drainage: components["schemas"]["Drainage"];
            warnings: components["schemas"]["Warning"][];
        };
        Product: {
            id: string;
            name: string;
            /** @description Mooduli laius (risti langussuunaga) */
            widthM: number;
            /** @description Mooduli pikkus (piki langussuunda) */
            lengthM: number;
            powerWp: number;
        };
        Setbacks: {
            /** @default 0.3 */
            eaveM: number;
            /** @default 0.3 */
            ridgeM: number;
            /** @default 0.3 */
            rakeM: number;
            /** @default 0.3 */
            hipValleyM: number;
            /** @default 0.3 */
            obstacleM: number;
        };
        LayoutParams: {
            productId: string;
            setbacks: components["schemas"]["Setbacks"];
            /**
             * @default along_slope
             * @enum {string}
             */
            mounting: "along_slope" | "across_slope";
            /** @description null = automaatne valik reeglite järgi (vt domeenidokument 3.4) */
            includeFacetIds?: string[] | null;
            /** @default 4 */
            minFacetAreaM2: number;
        };
        PlacedPanel: {
            id: string;
            facetId: string;
            polygon: components["schemas"]["GeoJsonPolygon"];
        };
        FacetLayout: {
            facetId: string;
            included: boolean;
            panelCount: number;
            kwp: number;
            annualKwh: number;
            /** @enum {string|null} */
            excludedReason: "NORTH_FACING" | "TOO_SMALL" | "TOO_STEEP" | "EXCLUDED_BY_USER" | null;
        };
        PanelLayout: {
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            createdAt: string;
            productId: string;
            params: components["schemas"]["LayoutParams"];
            panels: components["schemas"]["PlacedPanel"][];
            perFacet: components["schemas"]["FacetLayout"][];
            totals: {
                panelCount: number;
                kwp: number;
                annualKwh: number;
                usableAreaM2: number;
            };
            production: {
                /** @enum {string} */
                method: "pvgis" | "simple";
                /** @description Inimloetav kokkuvõte eeldustest (kaod, aastate vahemik jne) */
                assumptions: string;
            };
        };
        LoginRequest: {
            /** Format: email */
            email: string;
            password: string;
        };
        StaffUser: {
            /** Format: uuid */
            id: string;
            /** Format: email */
            email: string;
            name: string;
            /** @enum {string} */
            role: "admin" | "sales";
        };
        /** @enum {string} */
        RefinementStatus: "queued" | "running" | "completed" | "failed";
        /** @description Takistus, mille agent leidis ortofotolt ja mida mõõtmises polnud */
        RefinementObstacle: {
            /** @example AI1 */
            id: string;
            type: components["schemas"]["ObstacleType"];
            polygon: components["schemas"]["GeoJsonPolygon"];
            facetId: string | null;
            heightM: number | null;
            confidence: number;
            /** @description Mida agent fotol nägi (eesti keeles) */
            evidence: string;
        };
        /** @enum {string} */
        FacetFindingKind: "not_visible" | "shape_mismatch" | "shaded" | "existing_panels" | "other";
        /** @description Tahk, mis ortofotoga ei klapi või mille kohta on märkus */
        FacetFinding: {
            facetId: string;
            kind: components["schemas"]["FacetFindingKind"];
            confidence: number;
            evidence: string;
        };
        /** @description Kehtiv paigutus vs sama paigutus, kui agendi takistused lisada (ei salvestata) */
        RefinementLayoutImpact: {
            panelCountBefore: number;
            panelCountAfter: number;
            kwpBefore: number;
            kwpAfter: number;
        };
        RoofRefinement: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            measurementId: string;
            status: components["schemas"]["RefinementStatus"];
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            finishedAt: string | null;
            /** @description Agendi mudel, nt claude-opus-5-5 */
            model: string;
            /** @description Pildi allikas, nt „Maa- ja Ruumiamet, ortofoto (EESTIFOTO)“ */
            imagery: string | null;
            /** @description Agendi kokkuvõte eesti keeles */
            summary: string | null;
            confidence: number | null;
            obstacles: components["schemas"]["RefinementObstacle"][];
            facetFindings: components["schemas"]["FacetFinding"][];
            layoutImpact: components["schemas"]["RefinementLayoutImpact"] | null;
            /** @description Agendi sessiooni hind (hinnakirja järgi), USD */
            costUsd: number | null;
            error: string | null;
            /** @description Kliendi fotod, mida agent nägi (CC-7). Puudub, kui fotosid polnud. */
            photoIds?: string[];
            /** @description CC-9. Kehtiv paigutus uuesti arvutatud koos agendi leitud takistustega (AI-parandustega 3D-vaade).
             *     Toodang tahu kohta skaleeritud kehtiva paigutuse kWh/kWp järgi. Puudub, kui paigutust polnud.
             *      */
            refinedLayout?: components["schemas"]["PanelLayout"] | null;
        };
        RoofRefinementList: {
            items: components["schemas"]["RoofRefinement"][];
        };
        RoofPhotoUpload: {
            /** @description Fotofailid (JPEG, PNG, WebP, HEIC/HEIF), igaüks kuni 10 MB */
            photos: string[];
            /**
             * @description Klient lubab fotosid töödelda (sh AI-agendil) pakkumise tegemiseks
             * @enum {boolean}
             */
            consent: true;
            /** @description CC-10, valikuline: iga foto pildistamisinfo (mis sein, kust, mis suunas). Üks JSON-osa
             *     (`application/json`), massiiv samas järjekorras nagu `photos`; `null` fotol, mille kohta infot
             *     pole. Kui massiiv on lühem kui `photos`, pole ülejäänud fotodel infot. Vigane kirje → 422
             *     (`errors[].field` nt `captures[1].facingDeg`).
             *      */
            captures?: (components["schemas"]["RoofPhotoCapture"] | null)[];
        };
        PublicRoofPhoto: {
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            createdAt: string;
        };
        RoofPhotoUploadResult: {
            items: components["schemas"]["PublicRoofPhoto"][];
            /** @description Päringu fotode arv kokku pärast üleslaadimist */
            photoCount: number;
            /** @description Suurim lubatud fotode arv päringu kohta (10) */
            maxPhotos: number;
        };
        RoofPhoto: {
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            createdAt: string;
            /**
             * Format: date-time
             * @description Foto kustutatakse pärast seda (RETENTION_MONTHS)
             */
            expiresAt: string;
            widthPx: number;
            heightPx: number;
            sizeBytes: number;
            /** @description CC-10, valikuline. Pildistamisinfo, kui klient selle saatis */
            capture?: components["schemas"]["RoofPhotoCapture"] | null;
        };
        /**
         * @description CC-10. Mida foto näitab:
         *     - `wall`: üks sein otse eest;
         *     - `corner`: maja nurk diagonaalis, kaks seina korraga;
         *     - `eave`: räästas või vihmaveesüsteem lähedalt;
         *     - `roof`: katus (nt korsten, katuseaken);
         *     - `attic`: pööning seest (sarikad, soojustus);
         *     - `other`: muu.
         *
         * @enum {string}
         */
        PhotoKind: "wall" | "corner" | "eave" | "roof" | "attic" | "other";
        /**
         * @description CC-10. Kuidas pildistatud sein määrati:
         *     - `guide`: klient pildistas juhendi soovitatud kohast, telefoni asukohta ega suunda ei kontrollitud;
         *     - `device`: telefoni asukoht ja kompass näitasid seda seina;
         *     - `customer`: klient valis seina plaanil ise (nt kui telefon näitas teist seina).
         *
         * @enum {string}
         */
        PhotoSideSource: "guide" | "device" | "customer";
        /**
         * @description CC-10. Brauseri kvaliteedikontrolli hoiatus, millest hoolimata klient foto saatis
         * @enum {string}
         */
        PhotoQualityWarning: "blurry" | "dark" | "overexposed" | "low_resolution";
        /** @description CC-10. Telefoni andmed pildistamise hetkel (brauseri Geolocation ja DeviceOrientation, mitte EXIF).
         *     Asukoht on isikuandmed: see kustutatakse koos fotoga.
         *      */
        PhotoCamera: {
            position?: components["schemas"]["Position"];
            /** @description Asukoha täpsus meetrites (Geolocation `accuracy`) */
            accuracyM?: number;
            /** @description Kaamera vaatesuund, 0 = põhi, päripäeva */
            headingDeg?: number;
            /** @description Kaamera kalle, 0 = horisontaalne, positiivne = üles */
            pitchDeg?: number;
        };
        /** @description CC-10. Ühe foto pildistamisinfo pildistamisjuhendist (roadmap D). Seob foto hoone küljega, et AI ja
         *     töötaja teaksid, mida foto näitab. Seinad on põhjajoone servad WGS84-s, mitte id-d: id-d sõltuvad
         *     algoritmist, joon mitte.
         *      */
        RoofPhotoCapture: {
            kind: components["schemas"]["PhotoKind"];
            /** @description Pildistamiskoht juhendis (nt `W1`, `C2`). Ainult info, server seda ei kontrolli */
            spotId?: string;
            /** @description Pildistatud sein(ad) plaanil. `wall` ja `eave` - üks, `corner` - kaks */
            walls?: components["schemas"]["GeoJsonLineString"][];
            /** @description Pildistatud seina välisnormaal (nurga korral kahe seina poolitaja), 0 = põhi, päripäeva */
            facingDeg?: number;
            sideSource?: components["schemas"]["PhotoSideSource"];
            camera?: components["schemas"]["PhotoCamera"];
            qualityWarnings?: components["schemas"]["PhotoQualityWarning"][];
        };
        RoofPhotoList: {
            items: components["schemas"]["RoofPhoto"][];
        };
        /**
         * @description CC-11. Kaamera Fotoladu failinimest (mitme kaameraga lennul `forward` jne, muidu K1/K2).
         * @enum {string}
         */
        ObliqueDirection: "forward" | "backward" | "left" | "right" | "k1" | "k2" | "unknown";
        /**
         * @description CC-11. `OLDER_THAN_MODEL`: foto on vanem kui LOD2 mudel, maja ei pruugi fotol olla.
         * @enum {string}
         */
        ObliqueWarning: "OLDER_THAN_MODEL";
        /**
         * @description CC-11. Kust kaamera asend tuli:
         *     - `corners`: Fotoladu kaadri nurgad maapinnal (sageli 3–8 m nihkes);
         *     - `edges`: täpsustatud LOD2 katuse servade järgi fotol;
         *     - `search` (CC-14): nurgad olid kaugel nihkes, maja otsiti sama foto laiemalt väljalõikelt üles
         *       (katuse kontuur servadel, sees mitte rohelus) ja väljalõige tehti selle ümber;
         *     - `admin`: admin parandas klõpsudega.
         *
         * @enum {string}
         */
        ObliquePoseSource: "corners" | "edges" | "search" | "admin";
        /** @description CC-11. Kaamera asendi kokkuvõte (asend ise jääb serverisse). */
        ObliquePose: {
            source: components["schemas"]["ObliquePoseSource"];
            /** @description Fookus täiskaadri pikslites */
            focalPx: number;
            /** @description `admin`: klõpsude keskmine viga väljalõike pikslites */
            rmsPx?: number;
            /** @description `corners`/`edges`: katuseservade keskmine kaugus fotoservadest väljalõike pikslites */
            edgeDistancePx?: number;
        };
        /** @description CC-11. Maja väljalõike mõõdud (`GET …/crop`). */
        ObliqueCrop: {
            widthPx: number;
            heightPx: number;
        };
        ObliqueOutlinePoint: {
            /** @description Katusenurga tunnus, sama mis `ObliquePoseCorrection.points[].pointId` */
            id: string;
            /** @description Väljalõike piksel vasakult */
            x: number;
            /** @description Väljalõike piksel ülevalt */
            y: number;
        };
        /** @description CC-11. LOD2 katus väljalõikel praeguse asendiga: tahkude servad (`rings`, iga ring [[x, y], …])
         *     ja katusenurgad (`points`), mida admin saab parandamiseks valida.
         *      */
        ObliqueOutline: {
            rings: number[][][];
            points: components["schemas"]["ObliqueOutlinePoint"][];
        };
        ObliquePhotoWall: {
            wallId: string;
            /** @description 0 = selle seina parim foto */
            rank: number;
            /** @description Seina välisnormaali ja kaamera suuna vaheline nurk */
            viewAngleDeg: number;
            warnings: components["schemas"]["ObliqueWarning"][];
        };
        ObliquePhoto: {
            /** Format: uuid */
            id: string;
            /** @description Fotoladu foto id */
            sourceId: string;
            /** Format: date */
            takenOn: string;
            /** @description Viide pildi juurde, nt "Kaldaerofoto 2024-05-08, Maa- ja Ruumiamet" */
            credit: string;
            direction: components["schemas"]["ObliqueDirection"];
            /** @description Kuhu kaamera vaatab (0 = põhi, päripäeva) */
            viewAzimuthDeg: number;
            flightAltitudeM: number;
            /** @description Seinad, mida foto näitab */
            walls: components["schemas"]["ObliquePhotoWall"][];
            /** @description Maja väljalõige; `null`, kui seda fotot välja ei lõigatud */
            crop?: components["schemas"]["ObliqueCrop"] | null;
            pose?: components["schemas"]["ObliquePose"] | null;
            /** @description LOD2 katus väljalõikel; `null` ilma asendita */
            outline?: components["schemas"]["ObliqueOutline"] | null;
        };
        ObliqueWall: {
            id: string;
            /** @description Seina välisnormaal (0 = põhi, päripäeva) */
            facingDeg: number;
            line: components["schemas"]["GeoJsonLineString"];
            /** @description `ObliquePhoto.id`, parim esimesena */
            photoIds: string[];
        };
        ObliquePhotoList: {
            /** @description Millal Fotoladult küsiti; `null`, kui pole veel küsitud */
            fetchedAt: string | null;
            /** @description Andmete omanik, "Maa- ja Ruumiamet" */
            attribution: string;
            /** Format: uri */
            licenceUrl: string;
            walls: components["schemas"]["ObliqueWall"][];
            items: components["schemas"]["ObliquePhoto"][];
        };
        ObliquePoseCorrection: {
            points: {
                pointId: string;
                x: number;
                y: number;
            }[];
        };
        /**
         * @description `measured`: foto seina neli nurka sirgestati LOD2 seinale; `approximate`: hinnang.
         * @enum {string}
         */
        FacadeAccuracy: "measured" | "approximate";
        /**
         * @description Kust seina info tuli: kliendi foto või Maa- ja Ruumiameti kaldaerofoto (A3).
         * @enum {string}
         */
        FacadeImageKind: "customer" | "oblique";
        FacadeOpening: {
            /** @enum {string} */
            kind: "window" | "door";
            /** @description Keskpunkt 0–1 seina alguspunktist (`start`) lõpu (`end`) poole */
            centerAlong: number;
            /** @description Osa seina pikkusest */
            width: number;
            /** @description Osa seina kõrgusest maapinnast; uksel 0 */
            sill: number;
            /** @description Osa seina kõrgusest */
            height: number;
            /** @description Aken viilkolmnurgas, räästast kõrgemal */
            gable?: boolean;
        };
        /** @description Fotodelt mõõdetud räästa üleulatus ühe katuseserva all (horisontaalne kaugus katuse välisservast seinani).
         *     On mõõtmise `Edge.overhangM` ees (CC-16).
         *      */
        FacadeEave: {
            /** @description Räästaserva võti 3D-vaates (sorteeritud tippude võtmed, `|` vahel) */
            edgeKey: string;
            overhangM: number;
        };
        /** @description Seina külge kinnitatud varikatus või veranda katus. Kui `heightM` on sama kui katuse serv selle seina
         *     kohal (±0,3 m) või `width` ≥ 0,7, on see katusealune: sein taandub `depthM` võrra ja serva alla jäävad
         *     postid. Ühel seinal võib olla mitu katusealust (CC-13).
         *      */
        FacadeShelter: {
            wallId: string;
            edgeKey: string;
            centerAlong: number;
            width: number;
            depthM: number;
            heightM: number;
        };
        FacadeWall: {
            id: string;
            start: components["schemas"]["Position"];
            end: components["schemas"]["Position"];
            lengthM: number;
            /** @description Kõrgus räästani */
            heightM: number;
            /** @description Välisnormaal (0 = põhi, päripäeva) */
            facingDeg: number;
            openings: components["schemas"]["FacadeOpening"][];
            accuracy?: components["schemas"]["FacadeAccuracy"];
            /** @description Räästa all on veranda (postid, mitte sein) */
            open?: boolean;
            /** @description CC-13. Selle seina värv `#rrggbb`, kui see erineb `wallColor`-ist (nt must sissepääsumaht) */
            color?: string;
            /** @description CC-15. Maapinna kõrgus selle seina juures mudeli nullist (LOD2 maapind = hoone madalaim punkt), meetrites.
             *     Kaldus krundil on see seinati erinev; puudub = 0. Avade `sill` ja `height` jäävad seina kõrguse murdosaks
             *     mudeli nullist, nii et maapinna all olev seinaosa jääb 3D-vaates maapinna sisse.
             *      */
            groundM?: number;
            sources?: components["schemas"]["FacadeImageKind"][];
        };
        /** @description CC-12. Fassaadi lugemise tulemus. LOD2 jääb mõõdetud katuseks; fotod annavad värvi, avad, räästa ja
         *     varikatused.
         *      */
        FacadeAppearance: {
            /** @description Kokkuvõte eesti keeles (ilma aadressi ja inimesteta) */
            summary: string;
            confidence: number;
            note: string;
            /** @description Seina värv, `#rrggbb` */
            wallColor: string;
            /** @description Katuse värv, `#rrggbb` */
            roofColor: string;
            /** @description Räästa üleulatus, kui servapõhist mõõtu pole */
            eaveOverhangM: number;
            eaves?: components["schemas"]["FacadeEave"][];
            shelters?: components["schemas"]["FacadeShelter"][];
            photoCount: number;
            walls: components["schemas"]["FacadeWall"][];
        };
    };
    responses: {
        /** @description Vigane päring */
        BadRequest: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Pole sisse logitud või vale parool */
        Unauthorized: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Ei leitud (ka vale token) */
        NotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Olek ei luba toimingut (nt mõõtmine käib või puudub) */
        Conflict: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Valideerimise viga väljade kaupa */
        ValidationFailed: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ValidationProblem"];
            };
        };
        /** @description Liiga palju päringuid */
        TooManyRequests: {
            headers: {
                "Retry-After"?: number;
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Väline teenus (geokodeerija, andmeallikas) ei vastanud */
        UpstreamError: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
        BuildingId: string;
        RequestId: string;
        PhotoId: string;
        ObliquePhotoId: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getHealth: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Teenus töötab */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        status: "ok";
                        version?: string;
                    };
                };
            };
        };
    };
    searchAddresses: {
        parameters: {
            query: {
                q: string;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Aadressisoovitused */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["AddressSuggestion"][];
                    };
                };
            };
            400: components["responses"]["BadRequest"];
            429: components["responses"]["TooManyRequests"];
            502: components["responses"]["UpstreamError"];
        };
    };
    findBuildings: {
        parameters: {
            query: {
                lat: number;
                lng: number;
                radiusM?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Hoonekandidaadid, sorteeritud kauguse järgi */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["BuildingCandidate"][];
                    };
                };
            };
            400: components["responses"]["BadRequest"];
            429: components["responses"]["TooManyRequests"];
            502: components["responses"]["UpstreamError"];
        };
    };
    getBuildingRoof: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                buildingId: components["parameters"]["BuildingId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Katuse mõõtmine ja vaikepaigutus (esimene aktiivne toode). `id`-d on ajutised. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BuildingRoof"];
                };
            };
            /** @description Hoone kohta pole katuse 3D-andmeid (`NO_ROOF_DATA`) või neid ei õnnestu automaatselt mõõta (`GEOMETRY_INVALID`) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            429: components["responses"]["TooManyRequests"];
            502: components["responses"]["UpstreamError"];
        };
    };
    previewBuildingLayout: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                buildingId: components["parameters"]["BuildingId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LayoutParams"];
            };
        };
        responses: {
            /** @description Paigutus nende parameetritega. `id` on ajutine. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PanelLayout"];
                };
            };
            /** @description Hoone kohta pole katuse 3D-andmeid (`NO_ROOF_DATA`) või neid ei õnnestu automaatselt mõõta (`GEOMETRY_INVALID`) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["TooManyRequests"];
            502: components["responses"]["UpstreamError"];
        };
    };
    listBuildingRefinements: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                buildingId: components["parameters"]["BuildingId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Hoone ülevaatused, uusim esimesena */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoofRefinementList"];
                };
            };
            429: components["responses"]["TooManyRequests"];
        };
    };
    startBuildingRefinement: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                buildingId: components["parameters"]["BuildingId"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["StartBuildingRefinement"];
            };
        };
        responses: {
            /** @description Ülevaatus järjekorras (või olemasolev ülevaatus) */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoofRefinement"];
                };
            };
            /** @description Hoone kohta pole katuse 3D-andmeid (`NO_ROOF_DATA`) või neid ei õnnestu automaatselt mõõta (`GEOMETRY_INVALID`) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `AI_DISABLED` (AI-agent pole seadistatud) või `AI_DAILY_LIMIT` (päevane ülevaatuste piir täis) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            429: components["responses"]["TooManyRequests"];
        };
    };
    uploadBuildingPhotos: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                buildingId: components["parameters"]["BuildingId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["RoofPhotoUpload"];
            };
        };
        responses: {
            /** @description Fotod salvestatud (`photoCount` = selle üleslaadimise fotod) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoofPhotoUploadResult"];
                };
            };
            /** @description Hoone kohta pole katuse 3D-andmeid (`NO_ROOF_DATA`) või neid ei õnnestu automaatselt mõõta (`GEOMETRY_INVALID`) */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `PHOTO_TOO_LARGE`: fail on suurem kui 10 MB või faile on rohkem kui 10 */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `PHOTO_TYPE_UNSUPPORTED`: fail pole JPEG, PNG, WebP ega HEIC või seda ei saa avada */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["TooManyRequests"];
        };
    };
    createRoofRequest: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateRoofRequest"];
            };
        };
        responses: {
            /** @description Päring vastu võetud, mõõtmine järjekorras */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CreateRoofRequestResponse"];
                };
            };
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["TooManyRequests"];
        };
    };
    getRoofRequestPublic: {
        parameters: {
            query: {
                token: string;
            };
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Päringu olek */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PublicRoofRequest"];
                };
            };
            404: components["responses"]["NotFound"];
        };
    };
    uploadRoofPhotos: {
        parameters: {
            query: {
                token: string;
            };
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["RoofPhotoUpload"];
            };
        };
        responses: {
            /** @description Fotod salvestatud */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoofPhotoUploadResult"];
                };
            };
            404: components["responses"]["NotFound"];
            /** @description `PHOTO_LIMIT_REACHED`: päringul oleks rohkem kui 10 fotot */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `PHOTO_TOO_LARGE`: fail on suurem kui 10 MB või faile on rohkem kui 10 */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description `PHOTO_TYPE_UNSUPPORTED`: fail pole JPEG, PNG, WebP ega HEIC või seda ei saa avada */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["TooManyRequests"];
        };
    };
    listProducts: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Tooted */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Product"][];
                    };
                };
            };
        };
    };
    login: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoginRequest"];
            };
        };
        responses: {
            /** @description Sisse logitud. Vastus seab httpOnly küpsise `rf_session`. */
            200: {
                headers: {
                    "Set-Cookie"?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StaffUser"];
                };
            };
            401: components["responses"]["Unauthorized"];
            429: components["responses"]["TooManyRequests"];
        };
    };
    logout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Välja logitud */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getMe: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Sisse logitud kasutaja */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StaffUser"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    listRoofRequests: {
        parameters: {
            query?: {
                measurementStatus?: components["schemas"]["MeasurementStatus"];
                salesStatus?: components["schemas"]["SalesStatus"];
                /** @description Otsing aadressi, kliendi nime või e-posti järgi */
                q?: string;
                page?: number;
                pageSize?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Päringute nimekiri, uusimad eespool */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoofRequestList"];
                };
            };
            401: components["responses"]["Unauthorized"];
        };
    };
    getRoofRequest: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Päring koos mõõtmise ja kehtiva paigutusega */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoofRequestDetail"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
        };
    };
    updateRoofRequest: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateRoofRequest"];
            };
        };
        responses: {
            /** @description Uuendatud päring */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoofRequestDetail"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    remeasureRoofRequest: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Mõõtmine järjekorras */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        measurementStatus: components["schemas"]["MeasurementStatus"];
                    };
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
        };
    };
    recomputeLayout: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LayoutParams"];
            };
        };
        responses: {
            /** @description Uus kehtiv paigutus */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PanelLayout"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    listRoofRefinements: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Päringu täpsustused, uusim esimesena */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoofRefinementList"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
        };
    };
    startRoofRefinement: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Täpsustus järjekorras */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoofRefinement"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            /** @description `AI_DISABLED` (AI-agent pole seadistatud), `NO_MEASUREMENT` (mõõtmist pole või see käib),
             *     `REFINEMENT_RUNNING` (täpsustus juba käib)
             *      */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listRoofPhotos: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Päringu fotod */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RoofPhotoList"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
        };
    };
    getRoofPhotoContent: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
                photoId: components["parameters"]["PhotoId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Foto (JPEG, ilma metaandmeteta, pikem külg kuni 1568 px) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/jpeg": string;
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
        };
    };
    listObliquePhotos: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Kaldaerofotod ja seinad */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ObliquePhotoList"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
        };
    };
    refreshObliquePhotos: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Otsing on järjekorras; tulemus tuleb `GET`-iga mõne minuti pärast */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            /** @description `OBLIQUE_DISABLED` (kaldaerofotod on välja lülitatud), `NO_MEASUREMENT` (mõõtmist pole või see käib)
             *      */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getObliqueCrop: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
                obliquePhotoId: components["parameters"]["ObliquePhotoId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Väljalõige (JPEG) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/jpeg": string;
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
        };
    };
    correctObliquePose: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
                obliquePhotoId: components["parameters"]["ObliquePhotoId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ObliquePoseCorrection"];
            };
        };
        responses: {
            /** @description Foto parandatud asendi ja joonisega */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ObliquePhoto"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            /** @description `NO_CROP` (fotol pole väljalõiget ega asendit) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            422: components["responses"]["ValidationFailed"];
        };
    };
    getFacadePublic: {
        parameters: {
            query: {
                token: string;
            };
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Fassaadi tulemus */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FacadeAppearance"];
                };
            };
            404: components["responses"]["NotFound"];
        };
    };
    readFacadePublic: {
        parameters: {
            query: {
                token: string;
            };
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Uus fassaadi tulemus (salvestatud) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FacadeAppearance"];
                };
            };
            404: components["responses"]["NotFound"];
            /** @description `NOT_MEASURED` (mõõtmist pole), `NO_WALLS` (hoonel pole välisseinu), `NO_PHOTOS` (pole kliendi fotosid
             *     ega kaldaerofoto väljalõikeid), `AI_DISABLED` (fassaadi lugemine pole seadistatud)
             *      */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            429: components["responses"]["TooManyRequests"];
            502: components["responses"]["UpstreamError"];
        };
    };
    getFacade: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Fassaadi tulemus */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FacadeAppearance"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
        };
    };
    readFacade: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                requestId: components["parameters"]["RequestId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Uus fassaadi tulemus (salvestatud) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FacadeAppearance"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            /** @description `NOT_MEASURED` (mõõtmist pole), `NO_WALLS` (hoonel pole välisseinu), `NO_PHOTOS` (pole kliendi fotosid
             *     ega kaldaerofoto väljalõikeid), `AI_DISABLED` (fassaadi lugemine pole seadistatud)
             *      */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            502: components["responses"]["UpstreamError"];
        };
    };
}
