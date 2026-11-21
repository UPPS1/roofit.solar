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
         * @description Ei tagasta kontaktandmeid ega täit mõõtmist. `summary` on null, kui mõõtmine pole valmis või PUBLIC_SUMMARY_ENABLED=false.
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
    "/v1/admin/roof-requests/{requestId}/measurement/corrections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Paranda kehtivat mõõtmist operatsioonidega (uus versioon) või arvuta eelvaade
         * @description CC-4, ADR 0003. Operatsioonid rakendatakse kehtivale mõõtmisele (`baseMeasurementId`) antud järjekorras.
         *     Server arvutab pindalad, servad, rennid ja paneelide paigutuse uuesti (kehtiva paigutuse parameetritega,
         *     selle puudumisel vaikeparameetritega). Ilma `dryRun`-ita salvestatakse uus mõõtmise versioon, mis muutub
         *     kehtivaks (ka kliendi kokkuvõttes); vana versioon jääb ajalukku. `dryRun: true` ei salvesta midagi.
         *
         */
        post: operations["correctMeasurement"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/roof-requests/{requestId}/measurements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Päringu mõõtmise versioonid (uusim enne) */
        get: operations["listMeasurements"];
        put?: never;
        post?: never;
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
            correction?: components["schemas"]["MeasurementCorrectionInfo"];
        };
        MeasurementCorrection: {
            /**
             * Format: uuid
             * @description Kehtiva mõõtmise id, mille peale parandus tehakse. Kui see pole enam kehtiv → 409.
             */
            baseMeasurementId: string;
            ops: components["schemas"]["CorrectionOp"][];
            /** @description Töötaja märkus, nt „räästas joonise järgi“ */
            note?: string | null;
            /**
             * @description true = arvuta ja tagasta, aga ära salvesta (eelvaade)
             * @default false
             */
            dryRun: boolean;
        };
        /** @description Üks parandusoperatsioon. Liik on väljas `type`. */
        CorrectionOp: components["schemas"]["FillNotchesOp"] | components["schemas"]["OverhangOp"] | components["schemas"]["MoveVertexOp"] | components["schemas"]["RemoveFacetOp"] | components["schemas"]["ReplaceFacetOp"];
        /** @description Täidab kaldtahu ristkülikukujulised sisselõiked tahu enda telgedes (hari ja langus) tahu ümbritseva
         *     ristkülikuni, kui sisselõiget ei kata teine tahk. Uute tippude kõrgus tuleb tahu tasandilt.
         *      */
        FillNotchesOp: {
            /** @constant */
            type: "fillNotches";
            facetId: string;
        };
        /** @description Nihutab tahkude välimised räästad (eave) ja otsaservad (rake) tasapinnas väljapoole: räästas `eaveM`
         *     plaanis, otsaserv `rakeM` plaanis. Hari, neel, nurgahari ja seinaliide ei muutu, kalle ja asimuut ka mitte.
         *      */
        OverhangOp: {
            /** @constant */
            type: "overhang";
            eaveM: number;
            rakeM: number;
            /** @description Millistele tahkudele; null või puudub = kõik tahud */
            facetIds?: string[] | null;
        };
        /** @description Liigutab tahu tippu plaanis. Kõrgus arvutatakse tahu tasandilt. Kui sama tippu jagavad teised tahud,
         *     liigub see ka neis.
         *      */
        MoveVertexOp: {
            /** @constant */
            type: "moveVertex";
            facetId: string;
            /** @description Indeks `polygon.coordinates[0]`-s (sulgevat tippu ei loeta) */
            vertexIndex: number;
            to: components["schemas"]["Position"];
        };
        RemoveFacetOp: {
            /** @constant */
            type: "removeFacet";
            facetId: string;
        };
        /** @description Asendab tahu kuju (olemasolev `facetId`) või lisab uue tahu (uus `facetId`). Viimane abinõu, kui
         *     muud operatsioonid ei sobi. `vertexHeightsM` nagu `Facet.vertexHeightsM` (sama pikkus kui rõngas).
         *      */
        ReplaceFacetOp: {
            /** @constant */
            type: "replaceFacet";
            facetId: string;
            polygon: components["schemas"]["GeoJsonPolygon"];
            vertexHeightsM: number[];
        };
        /** @description Olemas ainult siis, kui see mõõtmise versioon on tehtud parandusega (CC-4). Puudub = automaatne mõõtmine.
         *      */
        MeasurementCorrectionInfo: {
            /** Format: uuid */
            baseMeasurementId: string;
            ops: components["schemas"]["CorrectionOp"][];
            note: string | null;
            /** Format: date-time */
            correctedAt: string;
            /** @description Töötaja nimi, kui teada */
            correctedBy: string | null;
        };
        CorrectionResult: {
            measurement: components["schemas"]["RoofMeasurement"];
            layout: components["schemas"]["PanelLayout"] | null;
        };
        MeasurementVersion: {
            /** Format: uuid */
            id: string;
            /** Format: date-time */
            measuredAt: string;
            /** @description Sama mis `source.provider` */
            provider: string;
            /** @description Sama mis `totals.areaSlopedM2` */
            areaSlopedM2: number;
            isCurrent: boolean;
            correction: components["schemas"]["MeasurementCorrectionInfo"] | null;
        };
        MeasurementVersionList: {
            items: components["schemas"]["MeasurementVersion"][];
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
        RequestId: string;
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
    correctMeasurement: {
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
                "application/json": components["schemas"]["MeasurementCorrection"];
            };
        };
        responses: {
            /** @description Parandatud mõõtmine ja selle paigutus (dryRun korral salvestamata) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorrectionResult"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
            /** @description `baseMeasurementId` ei ole enam kehtiv mõõtmine (code MEASUREMENT_CHANGED) või mõõtmist pole
             *     või see käib (code NO_MEASUREMENT).
             *      */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Vigane operatsioon (nt tundmatu tahk) või geomeetria, mida ei saa mõõta (code GEOMETRY_INVALID).
             *     `errors[].field` osutab operatsioonile, nt `ops[1].facetId`.
             *      */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ValidationProblem"];
                };
            };
        };
    };
    listMeasurements: {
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
            /** @description Versioonid, kehtiv on märgitud */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MeasurementVersionList"];
                };
            };
            401: components["responses"]["Unauthorized"];
            404: components["responses"]["NotFound"];
        };
    };
}
