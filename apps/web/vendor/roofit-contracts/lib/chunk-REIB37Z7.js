// src/index.ts
import createClient from "openapi-fetch";

// src/generated/openapi.json
var openapi_default = {
  openapi: "3.1.0",
  info: {
    title: "roofit.solar MVP API",
    version: "0.15.0",
    description: 'Leping frontendi (apps/web) ja backendi (apps/api) vahel. See fail on ainus t\xF5de nende vahel.\n\n- Muudatusi teeb ainult lepingu omanik (Lead). Protsess: AGENTS.md \u2192 "Lepingu muutmise protsess".\n- \xDChikud: meetrid, m\xB2, kraadid. Geomeetria: GeoJSON, WGS84, [lon, lat].\n- Asimuut: 0 = p\xF5hi, 90 = ida, p\xE4rip\xE4eva. Vaata docs/domain/roof-measurements.md.\n- Vead: application/problem+json (RFC 9457), skeem `Problem`.\n- Admin-endpointid n\xF5uavad seansik\xFCpsist `rf_session` (POST /v1/auth/login).\n'
  },
  servers: [
    {
      url: "http://localhost:4000",
      description: "Kohalik backend"
    },
    {
      url: "http://localhost:4010",
      description: "Prism mock (pnpm contract:mock)"
    }
  ],
  tags: [
    {
      name: "system"
    },
    {
      name: "public",
      description: "Avalikud endpointid kliendi voo jaoks"
    },
    {
      name: "auth"
    },
    {
      name: "admin",
      description: "Roofiti t\xF6\xF6tajate endpointid (vajavad sisselogimist)"
    }
  ],
  paths: {
    "/health": {
      get: {
        tags: [
          "system"
        ],
        operationId: "getHealth",
        summary: "Elutukse",
        responses: {
          "200": {
            description: "Teenus t\xF6\xF6tab",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: [
                    "status"
                  ],
                  properties: {
                    status: {
                      type: "string",
                      enum: [
                        "ok"
                      ]
                    },
                    version: {
                      type: "string"
                    }
                  }
                }
              }
            }
          }
        }
      }
    },
    "/v1/addresses/search": {
      get: {
        tags: [
          "public"
        ],
        operationId: "searchAddresses",
        summary: "Aadressi automaatne t\xE4itmine",
        parameters: [
          {
            name: "q",
            in: "query",
            required: true,
            schema: {
              type: "string",
              minLength: 3,
              maxLength: 200
            }
          },
          {
            name: "limit",
            in: "query",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              maximum: 10,
              default: 8
            }
          }
        ],
        responses: {
          "200": {
            description: "Aadressisoovitused",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: [
                    "items"
                  ],
                  properties: {
                    items: {
                      type: "array",
                      items: {
                        $ref: "#/components/schemas/AddressSuggestion"
                      }
                    }
                  }
                }
              }
            }
          },
          "400": {
            $ref: "#/components/responses/BadRequest"
          },
          "429": {
            $ref: "#/components/responses/TooManyRequests"
          },
          "502": {
            $ref: "#/components/responses/UpstreamError"
          }
        }
      }
    },
    "/v1/buildings": {
      get: {
        tags: [
          "public"
        ],
        operationId: "findBuildings",
        summary: "Hooned punkti l\xE4hedal (hoone kinnitamiseks kaardil)",
        parameters: [
          {
            name: "lat",
            in: "query",
            required: true,
            schema: {
              type: "number",
              minimum: -90,
              maximum: 90
            }
          },
          {
            name: "lng",
            in: "query",
            required: true,
            schema: {
              type: "number",
              minimum: -180,
              maximum: 180
            }
          },
          {
            name: "radiusM",
            in: "query",
            required: false,
            schema: {
              type: "number",
              minimum: 5,
              maximum: 200,
              default: 50
            }
          }
        ],
        responses: {
          "200": {
            description: "Hoonekandidaadid, sorteeritud kauguse j\xE4rgi",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: [
                    "items"
                  ],
                  properties: {
                    items: {
                      type: "array",
                      items: {
                        $ref: "#/components/schemas/BuildingCandidate"
                      }
                    }
                  }
                }
              }
            }
          },
          "400": {
            $ref: "#/components/responses/BadRequest"
          },
          "429": {
            $ref: "#/components/responses/TooManyRequests"
          },
          "502": {
            $ref: "#/components/responses/UpstreamError"
          }
        }
      }
    },
    "/v1/buildings/{buildingId}/roof": {
      get: {
        tags: [
          "public"
        ],
        operationId: "getBuildingRoof",
        summary: "Hoone katuse eelvaade enne p\xE4ringut (m\xF5\xF5dud, 3D, vaikepaigutus), midagi ei salvestata (CC-5)",
        parameters: [
          {
            $ref: "#/components/parameters/BuildingId"
          }
        ],
        responses: {
          "200": {
            description: "Katuse m\xF5\xF5tmine ja vaikepaigutus (esimene aktiivne toode). `id`-d on ajutised.",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/BuildingRoof"
                }
              }
            }
          },
          "404": {
            description: "Hoone kohta pole katuse 3D-andmeid (`NO_ROOF_DATA`) v\xF5i neid ei \xF5nnestu automaatselt m\xF5\xF5ta (`GEOMETRY_INVALID`)",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "429": {
            $ref: "#/components/responses/TooManyRequests"
          },
          "502": {
            $ref: "#/components/responses/UpstreamError"
          }
        }
      }
    },
    "/v1/buildings/{buildingId}/layout": {
      post: {
        tags: [
          "public"
        ],
        operationId: "previewBuildingLayout",
        summary: "Arvuta hoone paneelide paigutus teiste parameetritega, midagi ei salvestata (CC-5)",
        parameters: [
          {
            $ref: "#/components/parameters/BuildingId"
          }
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/LayoutParams"
              }
            }
          }
        },
        responses: {
          "200": {
            description: "Paigutus nende parameetritega. `id` on ajutine.",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PanelLayout"
                }
              }
            }
          },
          "404": {
            description: "Hoone kohta pole katuse 3D-andmeid (`NO_ROOF_DATA`) v\xF5i neid ei \xF5nnestu automaatselt m\xF5\xF5ta (`GEOMETRY_INVALID`)",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "422": {
            $ref: "#/components/responses/ValidationFailed"
          },
          "429": {
            $ref: "#/components/responses/TooManyRequests"
          },
          "502": {
            $ref: "#/components/responses/UpstreamError"
          }
        }
      }
    },
    "/v1/buildings/{buildingId}/refinements": {
      get: {
        tags: [
          "public"
        ],
        operationId: "listBuildingRefinements",
        summary: "Hoone AI-\xFClevaatused katuse eelvaates (CC-8), uusim esimesena",
        description: "Sama AI-agent kui CC-6, aga hoone kinnitamise sammus enne p\xE4ringut. Varjure\u017Eiim: ettepanekud ei\nmuuda m\xF5\xF5tmist ega paigutust. `measurementId` on siin \xFClevaatuse enda id (m\xF5\xF5tmine arvutati\neelvaate jaoks ega ole salvestatud).\n",
        parameters: [
          {
            $ref: "#/components/parameters/BuildingId"
          }
        ],
        responses: {
          "200": {
            description: "Hoone \xFClevaatused, uusim esimesena",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RoofRefinementList"
                }
              }
            }
          },
          "429": {
            $ref: "#/components/responses/TooManyRequests"
          }
        }
      },
      post: {
        tags: [
          "public"
        ],
        operationId: "startBuildingRefinement",
        summary: "K\xE4ivita hoone AI-\xFClevaatus katuse eelvaates (CC-8)",
        description: "Kui hoonel on viimase 30 p\xE4eva jooksul l\xF5petatud v\xF5i praegu k\xE4iv \xFClevaatus, tagastatakse see ja uut\nei alustata (iga \xFClevaatus maksab). Piirangud: k\xE4ivitusi IP kohta tunnis ja p\xE4evas kokku.\n",
        parameters: [
          {
            $ref: "#/components/parameters/BuildingId"
          }
        ],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/StartBuildingRefinement"
              }
            }
          }
        },
        responses: {
          "202": {
            description: "\xDClevaatus j\xE4rjekorras (v\xF5i olemasolev \xFClevaatus)",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RoofRefinement"
                }
              }
            }
          },
          "404": {
            description: "Hoone kohta pole katuse 3D-andmeid (`NO_ROOF_DATA`) v\xF5i neid ei \xF5nnestu automaatselt m\xF5\xF5ta (`GEOMETRY_INVALID`)",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "409": {
            description: "`AI_DISABLED` (AI-agent pole seadistatud) v\xF5i `AI_DAILY_LIMIT` (p\xE4evane \xFClevaatuste piir t\xE4is)",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "429": {
            $ref: "#/components/responses/TooManyRequests"
          }
        }
      }
    },
    "/v1/buildings/{buildingId}/photos": {
      post: {
        tags: [
          "public"
        ],
        operationId: "uploadBuildingPhotos",
        summary: "Kliendi fotod katusest hoone sammus, enne p\xE4ringut (CC-9)",
        description: "Sama mis `uploadRoofPhotos`, aga hoone kinnitamise sammus enne 3D-mudeli n\xE4gemist: AI-\xFClevaade\n(`startBuildingRefinement` koos `photoIds`-iga) kasutab neid kohe. Fotod seotakse p\xE4ringuga, kui\n`CreateRoofRequest.photoIds` need saadab; siduta fotod kustutatakse 7 p\xE4eva p\xE4rast.\n",
        parameters: [
          {
            $ref: "#/components/parameters/BuildingId"
          }
        ],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                $ref: "#/components/schemas/RoofPhotoUpload"
              },
              encoding: {
                photos: {
                  contentType: "image/jpeg, image/png, image/webp, image/heic, image/heif"
                },
                captures: {
                  contentType: "application/json"
                }
              }
            }
          }
        },
        responses: {
          "201": {
            description: "Fotod salvestatud (`photoCount` = selle \xFCleslaadimise fotod)",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RoofPhotoUploadResult"
                }
              }
            }
          },
          "404": {
            description: "Hoone kohta pole katuse 3D-andmeid (`NO_ROOF_DATA`) v\xF5i neid ei \xF5nnestu automaatselt m\xF5\xF5ta (`GEOMETRY_INVALID`)",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "413": {
            description: "`PHOTO_TOO_LARGE`: fail on suurem kui 10 MB v\xF5i faile on rohkem kui 10",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "415": {
            description: "`PHOTO_TYPE_UNSUPPORTED`: fail pole JPEG, PNG, WebP ega HEIC v\xF5i seda ei saa avada",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "422": {
            $ref: "#/components/responses/ValidationFailed"
          },
          "429": {
            $ref: "#/components/responses/TooManyRequests"
          }
        }
      }
    },
    "/v1/roof-requests": {
      post: {
        tags: [
          "public"
        ],
        operationId: "createRoofRequest",
        summary: "Kliendi p\xE4ring (k\xE4ivitab as\xFCnkroonse m\xF5\xF5tmise)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/CreateRoofRequest"
              }
            }
          }
        },
        responses: {
          "202": {
            description: "P\xE4ring vastu v\xF5etud, m\xF5\xF5tmine j\xE4rjekorras",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/CreateRoofRequestResponse"
                }
              }
            }
          },
          "422": {
            $ref: "#/components/responses/ValidationFailed"
          },
          "429": {
            $ref: "#/components/responses/TooManyRequests"
          }
        }
      }
    },
    "/v1/roof-requests/{requestId}": {
      get: {
        tags: [
          "public"
        ],
        operationId: "getRoofRequestPublic",
        summary: "P\xE4ringu olek ja kokkuv\xF5te kliendile",
        description: "Ei tagasta kontaktandmeid ega t\xE4it m\xF5\xF5tmist. `summary` on null, kui m\xF5\xF5tmine pole valmis v\xF5i PUBLIC_SUMMARY_ENABLED=false. `roofView` (CC-4) annab kliendi 3D-vaate jaoks katuse kuju ja paneelide paigutuse samadel tingimustel kui `summary`.",
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          },
          {
            name: "token",
            in: "query",
            required: true,
            schema: {
              type: "string",
              minLength: 20
            }
          }
        ],
        responses: {
          "200": {
            description: "P\xE4ringu olek",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PublicRoofRequest"
                }
              }
            }
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          }
        }
      }
    },
    "/v1/roof-requests/{requestId}/photos": {
      post: {
        tags: [
          "public"
        ],
        operationId: "uploadRoofPhotos",
        summary: "Kliendi fotod katusest AI-agendile (vabatahtlik, CC-7)",
        description: "Klient v\xF5ib staatuse lehel lisada kuni 10 fotot oma katusest (kokku p\xE4ringu kohta). AI-agent\n(CC-6) kasutab neid lisat\xF5endina; t\xF6\xF6taja n\xE4eb neid admin-vaates. Fotod on isikuandmed:\n`consent` peab olema `true`. Server eemaldab metaandmed (sh EXIF GPS), v\xE4hendab foto\npikema k\xFClje 1568 pikslini, salvestab JPEG-ina ja kustutab selle RETENTION_MONTHS kuu p\xE4rast.\n\xDChes p\xE4ringus 1\u201310 faili, iga\xFCks kuni 10 MB (JPEG, PNG, WebP, HEIC/HEIF). HEIC-i teisendab\nbrauser enne saatmist JPEG-iks, kui oskab; kui server HEIC-faili avada ei oska, vastab ta 415.\nAI_REFINEMENT=auto korral k\xE4ivitub p\xE4rast \xFCleslaadimist AI-t\xE4psustus (kui m\xF5\xF5tmine on valmis).\n",
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          },
          {
            name: "token",
            in: "query",
            required: true,
            schema: {
              type: "string",
              minLength: 20
            }
          }
        ],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                $ref: "#/components/schemas/RoofPhotoUpload"
              },
              encoding: {
                photos: {
                  contentType: "image/jpeg, image/png, image/webp, image/heic, image/heif"
                },
                captures: {
                  contentType: "application/json"
                }
              }
            }
          }
        },
        responses: {
          "201": {
            description: "Fotod salvestatud",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RoofPhotoUploadResult"
                }
              }
            }
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          },
          "409": {
            description: "`PHOTO_LIMIT_REACHED`: p\xE4ringul oleks rohkem kui 10 fotot",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "413": {
            description: "`PHOTO_TOO_LARGE`: fail on suurem kui 10 MB v\xF5i faile on rohkem kui 10",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "415": {
            description: "`PHOTO_TYPE_UNSUPPORTED`: fail pole JPEG, PNG, WebP ega HEIC v\xF5i seda ei saa avada",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "422": {
            $ref: "#/components/responses/ValidationFailed"
          },
          "429": {
            $ref: "#/components/responses/TooManyRequests"
          }
        }
      }
    },
    "/v1/products": {
      get: {
        tags: [
          "public"
        ],
        operationId: "listProducts",
        summary: "Paneelitooted",
        responses: {
          "200": {
            description: "Tooted",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: [
                    "items"
                  ],
                  properties: {
                    items: {
                      type: "array",
                      items: {
                        $ref: "#/components/schemas/Product"
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    },
    "/v1/auth/login": {
      post: {
        tags: [
          "auth"
        ],
        operationId: "login",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/LoginRequest"
              }
            }
          }
        },
        responses: {
          "200": {
            description: "Sisse logitud. Vastus seab httpOnly k\xFCpsise `rf_session`.",
            headers: {
              "Set-Cookie": {
                schema: {
                  type: "string"
                }
              }
            },
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/StaffUser"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "429": {
            $ref: "#/components/responses/TooManyRequests"
          }
        }
      }
    },
    "/v1/auth/logout": {
      post: {
        tags: [
          "auth"
        ],
        operationId: "logout",
        security: [
          {
            cookieAuth: []
          }
        ],
        responses: {
          "204": {
            description: "V\xE4lja logitud"
          }
        }
      }
    },
    "/v1/auth/me": {
      get: {
        tags: [
          "auth"
        ],
        operationId: "getMe",
        security: [
          {
            cookieAuth: []
          }
        ],
        responses: {
          "200": {
            description: "Sisse logitud kasutaja",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/StaffUser"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          }
        }
      }
    },
    "/v1/admin/roof-requests": {
      get: {
        tags: [
          "admin"
        ],
        operationId: "listRoofRequests",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            name: "measurementStatus",
            in: "query",
            required: false,
            schema: {
              $ref: "#/components/schemas/MeasurementStatus"
            }
          },
          {
            name: "salesStatus",
            in: "query",
            required: false,
            schema: {
              $ref: "#/components/schemas/SalesStatus"
            }
          },
          {
            name: "q",
            in: "query",
            required: false,
            description: "Otsing aadressi, kliendi nime v\xF5i e-posti j\xE4rgi",
            schema: {
              type: "string",
              maxLength: 200
            }
          },
          {
            name: "page",
            in: "query",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              default: 1
            }
          },
          {
            name: "pageSize",
            in: "query",
            required: false,
            schema: {
              type: "integer",
              minimum: 1,
              maximum: 100,
              default: 25
            }
          }
        ],
        responses: {
          "200": {
            description: "P\xE4ringute nimekiri, uusimad eespool",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RoofRequestList"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          }
        }
      }
    },
    "/v1/admin/roof-requests/{requestId}": {
      get: {
        tags: [
          "admin"
        ],
        operationId: "getRoofRequest",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          }
        ],
        responses: {
          "200": {
            description: "P\xE4ring koos m\xF5\xF5tmise ja kehtiva paigutusega",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RoofRequestDetail"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          }
        }
      },
      patch: {
        tags: [
          "admin"
        ],
        operationId: "updateRoofRequest",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          }
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/UpdateRoofRequest"
              }
            }
          }
        },
        responses: {
          "200": {
            description: "Uuendatud p\xE4ring",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RoofRequestDetail"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          },
          "422": {
            $ref: "#/components/responses/ValidationFailed"
          }
        }
      }
    },
    "/v1/admin/roof-requests/{requestId}/remeasure": {
      post: {
        tags: [
          "admin"
        ],
        operationId: "remeasureRoofRequest",
        summary: "K\xE4ivita m\xF5\xF5tmine uuesti",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          }
        ],
        responses: {
          "202": {
            description: "M\xF5\xF5tmine j\xE4rjekorras",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: [
                    "measurementStatus"
                  ],
                  properties: {
                    measurementStatus: {
                      $ref: "#/components/schemas/MeasurementStatus"
                    }
                  }
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          },
          "409": {
            $ref: "#/components/responses/Conflict"
          }
        }
      }
    },
    "/v1/admin/roof-requests/{requestId}/layout": {
      post: {
        tags: [
          "admin"
        ],
        operationId: "recomputeLayout",
        summary: "Arvuta paneelide paigutus uute parameetritega (salvestatakse kehtivaks)",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          }
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/LayoutParams"
              }
            }
          }
        },
        responses: {
          "200": {
            description: "Uus kehtiv paigutus",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PanelLayout"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          },
          "409": {
            $ref: "#/components/responses/Conflict"
          },
          "422": {
            $ref: "#/components/responses/ValidationFailed"
          }
        }
      }
    },
    "/v1/admin/roof-requests/{requestId}/refinements": {
      get: {
        tags: [
          "admin"
        ],
        operationId: "listRoofRefinements",
        summary: "AI-agendi t\xE4psustused (CC-6), uusim esimesena",
        description: "AI-agent v\xF5rdleb automaatset m\xF5\xF5tmist ortofotoga ja teeb ettepanekuid (puuduvad takistused,\ntahud, mis fotoga ei klapi). Varjure\u017Eiim: ettepanekud ei muuda m\xF5\xF5tmist ega paigutust.\n",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          }
        ],
        responses: {
          "200": {
            description: "P\xE4ringu t\xE4psustused, uusim esimesena",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RoofRefinementList"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          }
        }
      },
      post: {
        tags: [
          "admin"
        ],
        operationId: "startRoofRefinement",
        summary: "K\xE4ivita AI-agendi t\xE4psustus uusima m\xF5\xF5tmise kohta (CC-6)",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          }
        ],
        responses: {
          "202": {
            description: "T\xE4psustus j\xE4rjekorras",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RoofRefinement"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          },
          "409": {
            description: "`AI_DISABLED` (AI-agent pole seadistatud), `NO_MEASUREMENT` (m\xF5\xF5tmist pole v\xF5i see k\xE4ib),\n`REFINEMENT_RUNNING` (t\xE4psustus juba k\xE4ib)\n",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          }
        }
      }
    },
    "/v1/admin/roof-requests/{requestId}/photos": {
      get: {
        tags: [
          "admin"
        ],
        operationId: "listRoofPhotos",
        summary: "Kliendi fotod (CC-7), vanim esimesena",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          }
        ],
        responses: {
          "200": {
            description: "P\xE4ringu fotod",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RoofPhotoList"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          }
        }
      }
    },
    "/v1/admin/roof-requests/{requestId}/photos/{photoId}": {
      get: {
        tags: [
          "admin"
        ],
        operationId: "getRoofPhotoContent",
        summary: "Kliendi foto pilt (JPEG, CC-7)",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          },
          {
            $ref: "#/components/parameters/PhotoId"
          }
        ],
        responses: {
          "200": {
            description: "Foto (JPEG, ilma metaandmeteta, pikem k\xFClg kuni 1568 px)",
            content: {
              "image/jpeg": {
                schema: {
                  type: "string",
                  contentMediaType: "image/jpeg"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          }
        }
      }
    },
    "/v1/admin/roof-requests/{requestId}/oblique-photos": {
      get: {
        tags: [
          "admin"
        ],
        operationId: "listObliquePhotos",
        summary: "Kaldaerofotod seinte kaupa (CC-11, roadmap A)",
        description: "Maa- ja Ruumiameti kaldaerofotod (Fotoladu), mis n\xE4itavad p\xE4ringu maja seinu (ADR 0004).\nLeitakse p\xE4rast m\xF5\xF5tmist (`OBLIQUE_PHOTOS=1`) ja salvestatakse koos p\xE4ringuga. Kuni 4 fotol\n(\xFCks iga suuna kohta) on maja v\xE4ljal\xF5ige, kaamera asend ja LOD2 katuse joonis v\xE4ljal\xF5ikel.\nFotosid n\xE4eb ainult Roofiti t\xF6\xF6taja; iga pildi juures on viide `credit`.\nPole veel otsitud v\xF5i midagi ei leitud \u2192 `items` ja `walls` on t\xFChjad.\n",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          }
        ],
        responses: {
          "200": {
            description: "Kaldaerofotod ja seinad",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ObliquePhotoList"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          }
        }
      },
      post: {
        tags: [
          "admin"
        ],
        operationId: "refreshObliquePhotos",
        summary: "Otsi kaldaerofotod uuesti (CC-11)",
        description: "J\xE4rjekorrastab t\xF6\xF6 `find-oblique` ka siis, kui salvestatud tulemus on alla 30 p\xE4eva vana.\nAdmini parandatud asendid l\xE4hevad kaotsi (fotod leitakse uuesti).\n",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          }
        ],
        responses: {
          "202": {
            description: "Otsing on j\xE4rjekorras; tulemus tuleb `GET`-iga m\xF5ne minuti p\xE4rast"
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          },
          "409": {
            description: "`OBLIQUE_DISABLED` (kaldaerofotod on v\xE4lja l\xFClitatud), `NO_MEASUREMENT` (m\xF5\xF5tmist pole v\xF5i see k\xE4ib)\n",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          }
        }
      }
    },
    "/v1/admin/roof-requests/{requestId}/oblique-photos/{obliquePhotoId}/crop": {
      get: {
        tags: [
          "admin"
        ],
        operationId: "getObliqueCrop",
        summary: "Maja v\xE4ljal\xF5ige kaldaerofotolt (JPEG, CC-11)",
        description: "Pikslid vastavad `ObliquePhoto.crop` m\xF5\xF5tudele ja `outline` koordinaatidele.",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          },
          {
            $ref: "#/components/parameters/ObliquePhotoId"
          }
        ],
        responses: {
          "200": {
            description: "V\xE4ljal\xF5ige (JPEG)",
            content: {
              "image/jpeg": {
                schema: {
                  type: "string",
                  contentMediaType: "image/jpeg"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          }
        }
      }
    },
    "/v1/admin/roof-requests/{requestId}/oblique-photos/{obliquePhotoId}/pose": {
      post: {
        tags: [
          "admin"
        ],
        operationId: "correctObliquePose",
        summary: "Paranda kaamera asendit kl\xF5psudega (CC-11)",
        description: "Admin valib joonisel katusenurga (`outline.points`) ja vajutab kohta, kus see nurk fotol\ntegelikult on. 4\u20135 punktiga arvutatakse asend, alates 6 punktist ka fookus. Vastus on uus joonis.\n",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          },
          {
            $ref: "#/components/parameters/ObliquePhotoId"
          }
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/ObliquePoseCorrection"
              }
            }
          }
        },
        responses: {
          "200": {
            description: "Foto parandatud asendi ja joonisega",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ObliquePhoto"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          },
          "409": {
            description: "`NO_CROP` (fotol pole v\xE4ljal\xF5iget ega asendit)",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "422": {
            $ref: "#/components/responses/ValidationFailed"
          }
        }
      }
    },
    "/v1/roof-requests/{requestId}/facade": {
      get: {
        tags: [
          "public"
        ],
        operationId: "getFacadePublic",
        summary: "Fassaadi tulemus kliendile (CC-12)",
        description: "Viimane salvestatud fassaadi lugemine. 404 `NO_FACADE`, kui seda pole veel tehtud.",
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          },
          {
            name: "token",
            in: "query",
            required: true,
            schema: {
              type: "string",
              minLength: 20
            }
          }
        ],
        responses: {
          "200": {
            description: "Fassaadi tulemus",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/FacadeAppearance"
                }
              }
            }
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          }
        }
      },
      post: {
        tags: [
          "public"
        ],
        operationId: "readFacadePublic",
        summary: "Loe fassaad kliendi fotodelt (CC-12)",
        description: "AI loeb kliendi fotodelt (ja A3: kaldaerofotode v\xE4ljal\xF5igetelt) seinte ja katuse v\xE4rvi, aknad, uksed,\nr\xE4\xE4sta ja varikatused ning salvestab tulemuse. LOD2 katus ja paigutus ei muutu.\n",
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          },
          {
            name: "token",
            in: "query",
            required: true,
            schema: {
              type: "string",
              minLength: 20
            }
          }
        ],
        responses: {
          "200": {
            description: "Uus fassaadi tulemus (salvestatud)",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/FacadeAppearance"
                }
              }
            }
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          },
          "409": {
            description: "`NOT_MEASURED` (m\xF5\xF5tmist pole), `NO_WALLS` (hoonel pole v\xE4lisseinu), `NO_PHOTOS` (pole kliendi fotosid\nega kaldaerofoto v\xE4ljal\xF5ikeid), `AI_DISABLED` (fassaadi lugemine pole seadistatud)\n",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "429": {
            $ref: "#/components/responses/TooManyRequests"
          },
          "502": {
            $ref: "#/components/responses/UpstreamError"
          }
        }
      }
    },
    "/v1/admin/roof-requests/{requestId}/facade": {
      get: {
        tags: [
          "admin"
        ],
        operationId: "getFacade",
        summary: "Fassaadi tulemus (CC-12)",
        description: "Viimane salvestatud fassaadi lugemine. 404 `NO_FACADE`, kui seda pole veel tehtud.",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          }
        ],
        responses: {
          "200": {
            description: "Fassaadi tulemus",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/FacadeAppearance"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          }
        }
      },
      post: {
        tags: [
          "admin"
        ],
        operationId: "readFacade",
        summary: "Loe fassaad (CC-12, A3)",
        description: "Nagu `readFacadePublic`, kuid t\xF6\xF6tajale: piisab ka ainult kaldaerofotode v\xE4ljal\xF5igetest (kliendi fotodeta).\n",
        security: [
          {
            cookieAuth: []
          }
        ],
        parameters: [
          {
            $ref: "#/components/parameters/RequestId"
          }
        ],
        responses: {
          "200": {
            description: "Uus fassaadi tulemus (salvestatud)",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/FacadeAppearance"
                }
              }
            }
          },
          "401": {
            $ref: "#/components/responses/Unauthorized"
          },
          "404": {
            $ref: "#/components/responses/NotFound"
          },
          "409": {
            description: "`NOT_MEASURED` (m\xF5\xF5tmist pole), `NO_WALLS` (hoonel pole v\xE4lisseinu), `NO_PHOTOS` (pole kliendi fotosid\nega kaldaerofoto v\xE4ljal\xF5ikeid), `AI_DISABLED` (fassaadi lugemine pole seadistatud)\n",
            content: {
              "application/problem+json": {
                schema: {
                  $ref: "#/components/schemas/Problem"
                }
              }
            }
          },
          "502": {
            $ref: "#/components/responses/UpstreamError"
          }
        }
      }
    }
  },
  components: {
    securitySchemes: {
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "rf_session"
      }
    },
    parameters: {
      BuildingId: {
        name: "buildingId",
        in: "path",
        required: true,
        schema: {
          type: "string",
          minLength: 1,
          maxLength: 100
        }
      },
      RequestId: {
        name: "requestId",
        in: "path",
        required: true,
        schema: {
          type: "string",
          format: "uuid"
        }
      },
      PhotoId: {
        name: "photoId",
        in: "path",
        required: true,
        schema: {
          type: "string",
          format: "uuid"
        }
      },
      ObliquePhotoId: {
        name: "obliquePhotoId",
        in: "path",
        required: true,
        schema: {
          type: "string",
          format: "uuid"
        }
      }
    },
    responses: {
      BadRequest: {
        description: "Vigane p\xE4ring",
        content: {
          "application/problem+json": {
            schema: {
              $ref: "#/components/schemas/Problem"
            }
          }
        }
      },
      Unauthorized: {
        description: "Pole sisse logitud v\xF5i vale parool",
        content: {
          "application/problem+json": {
            schema: {
              $ref: "#/components/schemas/Problem"
            }
          }
        }
      },
      NotFound: {
        description: "Ei leitud (ka vale token)",
        content: {
          "application/problem+json": {
            schema: {
              $ref: "#/components/schemas/Problem"
            }
          }
        }
      },
      Conflict: {
        description: "Olek ei luba toimingut (nt m\xF5\xF5tmine k\xE4ib v\xF5i puudub)",
        content: {
          "application/problem+json": {
            schema: {
              $ref: "#/components/schemas/Problem"
            }
          }
        }
      },
      ValidationFailed: {
        description: "Valideerimise viga v\xE4ljade kaupa",
        content: {
          "application/problem+json": {
            schema: {
              $ref: "#/components/schemas/ValidationProblem"
            }
          }
        }
      },
      TooManyRequests: {
        description: "Liiga palju p\xE4ringuid",
        headers: {
          "Retry-After": {
            schema: {
              type: "integer"
            }
          }
        },
        content: {
          "application/problem+json": {
            schema: {
              $ref: "#/components/schemas/Problem"
            }
          }
        }
      },
      UpstreamError: {
        description: "V\xE4line teenus (geokodeerija, andmeallikas) ei vastanud",
        content: {
          "application/problem+json": {
            schema: {
              $ref: "#/components/schemas/Problem"
            }
          }
        }
      }
    },
    schemas: {
      Problem: {
        type: "object",
        required: [
          "type",
          "title",
          "status"
        ],
        properties: {
          type: {
            type: "string",
            description: "URI v\xF5i 'about:blank'"
          },
          title: {
            type: "string"
          },
          status: {
            type: "integer"
          },
          detail: {
            type: "string"
          },
          code: {
            type: "string",
            description: "Masinloetav veakood, nt RATE_LIMITED, UPSTREAM_TIMEOUT, MEASUREMENT_IN_PROGRESS"
          },
          instance: {
            type: "string"
          }
        }
      },
      ValidationProblem: {
        allOf: [
          {
            $ref: "#/components/schemas/Problem"
          },
          {
            type: "object",
            required: [
              "errors"
            ],
            properties: {
              errors: {
                type: "array",
                items: {
                  type: "object",
                  required: [
                    "field",
                    "message"
                  ],
                  properties: {
                    field: {
                      type: "string",
                      description: "JSON-tee, nt contact.email"
                    },
                    message: {
                      type: "string"
                    }
                  }
                }
              }
            }
          }
        ]
      },
      Position: {
        type: "array",
        description: "[lon, lat] WGS84",
        minItems: 2,
        maxItems: 2,
        items: {
          type: "number"
        }
      },
      GeoJsonPolygon: {
        type: "object",
        required: [
          "type",
          "coordinates"
        ],
        properties: {
          type: {
            type: "string",
            const: "Polygon"
          },
          coordinates: {
            type: "array",
            minItems: 1,
            items: {
              type: "array",
              minItems: 4,
              items: {
                $ref: "#/components/schemas/Position"
              }
            }
          }
        }
      },
      GeoJsonLineString: {
        type: "object",
        required: [
          "type",
          "coordinates"
        ],
        properties: {
          type: {
            type: "string",
            const: "LineString"
          },
          coordinates: {
            type: "array",
            minItems: 2,
            items: {
              $ref: "#/components/schemas/Position"
            }
          }
        }
      },
      MeasurementStatus: {
        type: "string",
        enum: [
          "queued",
          "measuring",
          "measured",
          "needs_manual_review",
          "failed"
        ],
        description: "queued \u2192 measuring \u2192 measured | needs_manual_review | failed.\nneeds_manual_review: automaatika ei saanud usaldusv\xE4\xE4rset tulemust, p\xE4ring l\xE4heb k\xE4sitsi m\xF5\xF5tmisse.\nfailed: tehniline viga p\xE4rast korduskatseid (admin saab k\xE4ivitada remeasure).\n"
      },
      SalesStatus: {
        type: "string",
        enum: [
          "new",
          "in_progress",
          "quoted",
          "closed"
        ]
      },
      AddressSuggestion: {
        type: "object",
        required: [
          "id",
          "label",
          "lat",
          "lng"
        ],
        properties: {
          id: {
            type: "string",
            description: "Allika aadressi ID (stabiilne)"
          },
          label: {
            type: "string",
            example: "Tamme tn 5, Tartu linn, Tartumaa"
          },
          lat: {
            type: "number"
          },
          lng: {
            type: "number"
          }
        }
      },
      BuildingCandidate: {
        type: "object",
        required: [
          "id",
          "footprint",
          "areaM2",
          "distanceM",
          "containsAddressPoint"
        ],
        properties: {
          id: {
            type: "string"
          },
          footprint: {
            $ref: "#/components/schemas/GeoJsonPolygon"
          },
          areaM2: {
            type: "number"
          },
          distanceM: {
            type: "number",
            description: "Kaugus aadressipunktist (0, kui punkt on hoone sees)"
          },
          containsAddressPoint: {
            type: "boolean"
          }
        }
      },
      Contact: {
        type: "object",
        required: [
          "name",
          "email"
        ],
        properties: {
          name: {
            type: "string",
            minLength: 2,
            maxLength: 120
          },
          email: {
            type: "string",
            format: "email",
            maxLength: 200
          },
          phone: {
            type: [
              "string",
              "null"
            ],
            maxLength: 40
          }
        }
      },
      Consent: {
        type: "object",
        required: [
          "accepted",
          "textVersion"
        ],
        properties: {
          accepted: {
            type: "boolean",
            const: true
          },
          textVersion: {
            type: "string",
            description: "N\xF5usolekuteksti versioon, mida klient n\xE4gi, nt privacy-2026-11",
            example: "privacy-2026-11"
          }
        }
      },
      CreateRoofRequest: {
        type: "object",
        required: [
          "address",
          "buildingId",
          "contact",
          "consent"
        ],
        properties: {
          address: {
            $ref: "#/components/schemas/AddressSuggestion"
          },
          buildingId: {
            type: [
              "string",
              "null"
            ],
            description: "Kliendi kinnitatud hoone. null = klient ei leidnud hoonet kaardilt (l\xE4heb k\xE4sitsi m\xF5\xF5tmisse)."
          },
          contact: {
            $ref: "#/components/schemas/Contact"
          },
          notes: {
            type: [
              "string",
              "null"
            ],
            maxLength: 2e3
          },
          consent: {
            $ref: "#/components/schemas/Consent"
          },
          website: {
            type: "string",
            maxLength: 200,
            description: "Honeypot (UI-s peidetud). Inimene j\xE4tab t\xFChjaks. Kui v\xE4li on t\xE4idetud, vastab server 202 v\xF5ltsitud ID-ga ja ei salvesta midagi (vt BE-4.1)."
          },
          photoIds: {
            type: "array",
            maxItems: 10,
            description: "CC-9. Hoone sammus \xFCles laaditud fotod (`uploadBuildingPhotos`), mis seotakse selle p\xE4ringuga.",
            items: {
              type: "string",
              format: "uuid"
            }
          }
        }
      },
      CreateRoofRequestResponse: {
        type: "object",
        required: [
          "id",
          "publicToken",
          "measurementStatus"
        ],
        properties: {
          id: {
            type: "string",
            format: "uuid"
          },
          publicToken: {
            type: "string",
            description: "Kliendi ligip\xE4\xE4sut\xF5end staatuse lehe jaoks. N\xE4idatakse ainult \xFCks kord."
          },
          measurementStatus: {
            $ref: "#/components/schemas/MeasurementStatus"
          }
        }
      },
      PublicRoofRequest: {
        type: "object",
        required: [
          "id",
          "addressLabel",
          "measurementStatus",
          "createdAt",
          "summary"
        ],
        properties: {
          id: {
            type: "string",
            format: "uuid"
          },
          addressLabel: {
            type: "string"
          },
          measurementStatus: {
            $ref: "#/components/schemas/MeasurementStatus"
          },
          createdAt: {
            type: "string",
            format: "date-time"
          },
          summary: {
            oneOf: [
              {
                $ref: "#/components/schemas/RoofSummary"
              },
              {
                type: "null"
              }
            ]
          },
          roofView: {
            description: "Katuse kuju ja paneelide paigutus kliendi 3D-vaate jaoks (CC-4). null samadel tingimustel kui `summary`; puudub vanemate API-versioonide vastustes.",
            oneOf: [
              {
                $ref: "#/components/schemas/PublicRoofView"
              },
              {
                type: "null"
              }
            ]
          },
          photoCount: {
            type: "integer",
            minimum: 0,
            maximum: 10,
            description: "Kliendi lisatud fotode arv (CC-7); puudub vanemate API-versioonide vastustes."
          }
        }
      },
      PublicRoofView: {
        type: "object",
        description: "Joonistamiseks vajalik osa m\xF5\xF5tmisest ja kehtivast paigutusest. Vihmavees\xFCsteem, hoiatused, takistused ja andmeallikas j\xE4\xE4vad v\xE4lja (need on Roofiti t\xF6\xF6tajale).",
        required: [
          "footprint",
          "facets",
          "edges",
          "panels",
          "perFacet"
        ],
        properties: {
          footprint: {
            $ref: "#/components/schemas/GeoJsonPolygon"
          },
          facets: {
            type: "array",
            items: {
              $ref: "#/components/schemas/Facet"
            }
          },
          edges: {
            type: "array",
            items: {
              $ref: "#/components/schemas/Edge"
            }
          },
          panels: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PlacedPanel"
            }
          },
          perFacet: {
            type: "array",
            items: {
              $ref: "#/components/schemas/FacetLayout"
            }
          }
        }
      },
      RoofSummary: {
        type: "object",
        required: [
          "roofAreaSlopedM2",
          "usableAreaM2",
          "panelCount",
          "kwp",
          "annualKwh"
        ],
        properties: {
          roofAreaSlopedM2: {
            type: "number"
          },
          usableAreaM2: {
            type: "number"
          },
          panelCount: {
            type: "integer"
          },
          kwp: {
            type: "number"
          },
          annualKwh: {
            type: "number"
          }
        }
      },
      RoofRequestListItem: {
        type: "object",
        required: [
          "id",
          "addressLabel",
          "contactName",
          "createdAt",
          "measurementStatus",
          "salesStatus",
          "kwp"
        ],
        properties: {
          id: {
            type: "string",
            format: "uuid"
          },
          addressLabel: {
            type: "string"
          },
          contactName: {
            type: "string"
          },
          createdAt: {
            type: "string",
            format: "date-time"
          },
          measurementStatus: {
            $ref: "#/components/schemas/MeasurementStatus"
          },
          salesStatus: {
            $ref: "#/components/schemas/SalesStatus"
          },
          kwp: {
            type: [
              "number",
              "null"
            ]
          }
        }
      },
      RoofRequestList: {
        type: "object",
        required: [
          "items",
          "page",
          "pageSize",
          "total"
        ],
        properties: {
          items: {
            type: "array",
            items: {
              $ref: "#/components/schemas/RoofRequestListItem"
            }
          },
          page: {
            type: "integer"
          },
          pageSize: {
            type: "integer"
          },
          total: {
            type: "integer"
          }
        }
      },
      MeasurementError: {
        type: "object",
        required: [
          "code",
          "message"
        ],
        properties: {
          code: {
            type: "string",
            enum: [
              "BUILDING_NOT_FOUND",
              "NO_ROOF_DATA",
              "PROVIDER_ERROR",
              "GEOMETRY_INVALID",
              "CUSTOMER_SKIPPED_BUILDING",
              "INTERNAL_ERROR"
            ]
          },
          message: {
            type: "string"
          }
        }
      },
      RoofRequestDetail: {
        type: "object",
        required: [
          "id",
          "address",
          "buildingId",
          "contact",
          "notes",
          "consent",
          "measurementStatus",
          "measurementError",
          "salesStatus",
          "internalNotes",
          "createdAt",
          "updatedAt",
          "measurement",
          "layout"
        ],
        properties: {
          id: {
            type: "string",
            format: "uuid"
          },
          address: {
            $ref: "#/components/schemas/AddressSuggestion"
          },
          buildingId: {
            type: [
              "string",
              "null"
            ]
          },
          contact: {
            $ref: "#/components/schemas/Contact"
          },
          notes: {
            type: [
              "string",
              "null"
            ]
          },
          consent: {
            type: "object",
            required: [
              "acceptedAt",
              "textVersion"
            ],
            properties: {
              acceptedAt: {
                type: "string",
                format: "date-time"
              },
              textVersion: {
                type: "string"
              }
            }
          },
          measurementStatus: {
            $ref: "#/components/schemas/MeasurementStatus"
          },
          measurementError: {
            oneOf: [
              {
                $ref: "#/components/schemas/MeasurementError"
              },
              {
                type: "null"
              }
            ]
          },
          salesStatus: {
            $ref: "#/components/schemas/SalesStatus"
          },
          internalNotes: {
            type: [
              "string",
              "null"
            ]
          },
          createdAt: {
            type: "string",
            format: "date-time"
          },
          updatedAt: {
            type: "string",
            format: "date-time"
          },
          measurement: {
            oneOf: [
              {
                $ref: "#/components/schemas/RoofMeasurement"
              },
              {
                type: "null"
              }
            ]
          },
          layout: {
            oneOf: [
              {
                $ref: "#/components/schemas/PanelLayout"
              },
              {
                type: "null"
              }
            ]
          }
        }
      },
      UpdateRoofRequest: {
        type: "object",
        minProperties: 1,
        properties: {
          salesStatus: {
            $ref: "#/components/schemas/SalesStatus"
          },
          internalNotes: {
            type: [
              "string",
              "null"
            ],
            maxLength: 5e3
          }
        }
      },
      DataSource: {
        type: "object",
        required: [
          "provider",
          "quality"
        ],
        properties: {
          provider: {
            type: "string",
            description: "Allika ID, nt fixture, lod2-ee, google-solar"
          },
          quality: {
            type: "string",
            enum: [
              "high",
              "medium",
              "low"
            ]
          },
          capturedAt: {
            type: [
              "string",
              "null"
            ],
            format: "date",
            description: "Allika andmete kogumise kuup\xE4ev, kui teada"
          }
        }
      },
      BuildingInfo: {
        type: "object",
        required: [
          "footprint",
          "eaveHeightM",
          "ridgeHeightM",
          "eaveHeightEstimated"
        ],
        properties: {
          footprint: {
            $ref: "#/components/schemas/GeoJsonPolygon"
          },
          eaveHeightM: {
            type: [
              "number",
              "null"
            ]
          },
          ridgeHeightM: {
            type: [
              "number",
              "null"
            ]
          },
          eaveHeightEstimated: {
            type: "boolean"
          },
          overhangSource: {
            type: "string",
            enum: [
              "register",
              "default"
            ],
            description: "CC-16. Kust tulevad servade `overhangM` v\xE4\xE4rtused: `register` = ehitisregistri ehitisalune pind v\xF5rreldes\nkatuse kontuuriga, `default` = t\xFC\xFCpilised r\xE4\xE4stad (roof-measurements.md \xA73.7). Fotodelt m\xF5\xF5detud r\xE4\xE4stad\non fassaadi tulemuses (`FacadeAppearance.eaves`) ja on nende ees.\n"
          }
        }
      },
      Orientation: {
        type: "string",
        enum: [
          "N",
          "NE",
          "E",
          "SE",
          "S",
          "SW",
          "W",
          "NW",
          "FLAT"
        ]
      },
      Facet: {
        type: "object",
        required: [
          "id",
          "polygon",
          "pitchDeg",
          "azimuthDeg",
          "orientation",
          "areaPlanM2",
          "areaSlopedM2"
        ],
        properties: {
          id: {
            type: "string",
            example: "F1"
          },
          polygon: {
            $ref: "#/components/schemas/GeoJsonPolygon"
          },
          pitchDeg: {
            type: "number",
            minimum: 0,
            maximum: 90
          },
          azimuthDeg: {
            type: "number",
            minimum: 0,
            exclusiveMaximum: 360
          },
          orientation: {
            $ref: "#/components/schemas/Orientation"
          },
          areaPlanM2: {
            type: "number"
          },
          areaSlopedM2: {
            type: "number"
          },
          vertexHeightsM: {
            type: "array",
            items: {
              type: "number"
            },
            description: "Valikuline (CC-1, v0.2.0). Iga `polygon.coordinates[0]` tipu k\xF5rgus maapinnast meetrites,\nsamas j\xE4rjekorras ja sama pikkusega kui v\xE4limine r\xF5ngas (ka sulgev tipp). Kasutatakse 3D-vaates.\nPuudub, kui andmeallikas k\xF5rgusi ei anna; siis joonistab FE katuse `pitchDeg` ja\n`building.eaveHeightM` p\xF5hjal v\xF5i j\xE4tab 3D-vaate v\xE4lja.\n"
          }
        }
      },
      EdgeType: {
        type: "string",
        enum: [
          "ridge",
          "hip",
          "valley",
          "eave",
          "rake",
          "wall"
        ]
      },
      Edge: {
        type: "object",
        required: [
          "id",
          "type",
          "line",
          "lengthM",
          "facetIds"
        ],
        properties: {
          id: {
            type: "string",
            example: "E1"
          },
          type: {
            $ref: "#/components/schemas/EdgeType"
          },
          line: {
            $ref: "#/components/schemas/GeoJsonLineString"
          },
          lengthM: {
            type: "number",
            description: "3D-pikkus (kaldserva korral tegelik, mitte plaaniprojektsioon)"
          },
          facetIds: {
            type: "array",
            minItems: 1,
            maxItems: 2,
            items: {
              type: "string"
            }
          },
          overhangM: {
            type: "number",
            minimum: 0,
            description: "CC-16. R\xE4\xE4sta \xFCleulatus selle serva all (ainult `eave` ja `rake`): horisontaalne kaugus katuse v\xE4lisservast\nseinani, meetrites. LOD2 katuse kontuur on katuse v\xE4lisserv, sein on selle v\xF5rra sees\n(roof-measurements.md \xA73.7). Katuse pindala ja servade pikkused seda ei muuda.\n"
          }
        }
      },
      ObstacleType: {
        type: "string",
        enum: [
          "chimney",
          "skylight",
          "vent",
          "dormer",
          "other"
        ]
      },
      Obstacle: {
        type: "object",
        required: [
          "id",
          "type",
          "polygon",
          "facetId",
          "heightM"
        ],
        properties: {
          id: {
            type: "string"
          },
          type: {
            $ref: "#/components/schemas/ObstacleType"
          },
          polygon: {
            $ref: "#/components/schemas/GeoJsonPolygon"
          },
          facetId: {
            type: [
              "string",
              "null"
            ]
          },
          heightM: {
            type: [
              "number",
              "null"
            ]
          }
        }
      },
      EdgeLengths: {
        type: "object",
        required: [
          "ridge",
          "hip",
          "valley",
          "eave",
          "rake",
          "wall"
        ],
        properties: {
          ridge: {
            type: "number"
          },
          hip: {
            type: "number"
          },
          valley: {
            type: "number"
          },
          eave: {
            type: "number"
          },
          rake: {
            type: "number"
          },
          wall: {
            type: "number"
          }
        }
      },
      RoofTotals: {
        type: "object",
        required: [
          "facetCount",
          "areaPlanM2",
          "areaSlopedM2",
          "edgeLengthsM"
        ],
        properties: {
          facetCount: {
            type: "integer"
          },
          areaPlanM2: {
            type: "number"
          },
          areaSlopedM2: {
            type: "number"
          },
          edgeLengthsM: {
            $ref: "#/components/schemas/EdgeLengths"
          }
        }
      },
      GutterRun: {
        type: "object",
        required: [
          "id",
          "edgeIds",
          "lengthM",
          "closedLoop",
          "downpipes"
        ],
        properties: {
          id: {
            type: "string"
          },
          edgeIds: {
            type: "array",
            items: {
              type: "string"
            }
          },
          lengthM: {
            type: "number"
          },
          closedLoop: {
            type: "boolean"
          },
          downpipes: {
            type: "integer"
          }
        }
      },
      Drainage: {
        type: "object",
        required: [
          "gutterLengthM",
          "gutterRuns",
          "insideCorners",
          "outsideCorners",
          "endCaps",
          "outlets",
          "downpipes",
          "downpipeLengthM",
          "rules"
        ],
        properties: {
          gutterLengthM: {
            type: "number"
          },
          gutterRuns: {
            type: "array",
            items: {
              $ref: "#/components/schemas/GutterRun"
            }
          },
          insideCorners: {
            type: "integer"
          },
          outsideCorners: {
            type: "integer"
          },
          endCaps: {
            type: "integer"
          },
          outlets: {
            type: "integer"
          },
          downpipes: {
            type: "integer"
          },
          downpipeLengthM: {
            type: "number"
          },
          rules: {
            type: "object",
            required: [
              "maxGutterPerDownpipeM",
              "defaultEaveHeightM"
            ],
            properties: {
              maxGutterPerDownpipeM: {
                type: "number"
              },
              defaultEaveHeightM: {
                type: "number"
              }
            }
          }
        }
      },
      WarningCode: {
        type: "string",
        enum: [
          "LOW_QUALITY_SOURCE",
          "BUILDING_AMBIGUOUS",
          "FLAT_ROOF",
          "STEEP_FACET",
          "SMALL_FACET",
          "OBSTACLES_UNKNOWN",
          "EAVE_HEIGHT_ESTIMATED",
          "PARTIAL_COVERAGE",
          "GEOMETRY_REPAIRED"
        ]
      },
      Warning: {
        type: "object",
        required: [
          "code",
          "message"
        ],
        properties: {
          code: {
            $ref: "#/components/schemas/WarningCode"
          },
          message: {
            type: "string"
          },
          facetId: {
            type: [
              "string",
              "null"
            ]
          }
        }
      },
      StartBuildingRefinement: {
        type: "object",
        description: "CC-9. Fotod (`uploadBuildingPhotos`), mida agent n\xE4eb. Teiste fotodega alustatakse uus \xFClevaade.",
        properties: {
          photoIds: {
            type: "array",
            maxItems: 10,
            items: {
              type: "string",
              format: "uuid"
            }
          }
        }
      },
      BuildingRoof: {
        type: "object",
        required: [
          "buildingId",
          "measurement",
          "layout"
        ],
        description: "Katuse eelvaade hoone kinnitamise sammus (CC-5). Arvutatakse iga kord uuesti, ei salvestata.",
        properties: {
          buildingId: {
            type: "string"
          },
          measurement: {
            $ref: "#/components/schemas/RoofMeasurement"
          },
          layout: {
            oneOf: [
              {
                $ref: "#/components/schemas/PanelLayout"
              },
              {
                type: "null"
              }
            ]
          }
        }
      },
      RoofMeasurement: {
        type: "object",
        required: [
          "id",
          "measuredAt",
          "source",
          "building",
          "facets",
          "edges",
          "obstacles",
          "totals",
          "drainage",
          "warnings"
        ],
        properties: {
          id: {
            type: "string",
            format: "uuid"
          },
          measuredAt: {
            type: "string",
            format: "date-time"
          },
          source: {
            $ref: "#/components/schemas/DataSource"
          },
          building: {
            $ref: "#/components/schemas/BuildingInfo"
          },
          facets: {
            type: "array",
            items: {
              $ref: "#/components/schemas/Facet"
            }
          },
          edges: {
            type: "array",
            items: {
              $ref: "#/components/schemas/Edge"
            }
          },
          obstacles: {
            type: "array",
            items: {
              $ref: "#/components/schemas/Obstacle"
            }
          },
          totals: {
            $ref: "#/components/schemas/RoofTotals"
          },
          drainage: {
            $ref: "#/components/schemas/Drainage"
          },
          warnings: {
            type: "array",
            items: {
              $ref: "#/components/schemas/Warning"
            }
          }
        }
      },
      Product: {
        type: "object",
        required: [
          "id",
          "name",
          "widthM",
          "lengthM",
          "powerWp"
        ],
        properties: {
          id: {
            type: "string"
          },
          name: {
            type: "string"
          },
          widthM: {
            type: "number",
            description: "Mooduli laius (risti langussuunaga)"
          },
          lengthM: {
            type: "number",
            description: "Mooduli pikkus (piki langussuunda)"
          },
          powerWp: {
            type: "number"
          }
        }
      },
      Setbacks: {
        type: "object",
        required: [
          "eaveM",
          "ridgeM",
          "rakeM",
          "hipValleyM",
          "obstacleM"
        ],
        properties: {
          eaveM: {
            type: "number",
            minimum: 0,
            maximum: 3,
            default: 0.3
          },
          ridgeM: {
            type: "number",
            minimum: 0,
            maximum: 3,
            default: 0.3
          },
          rakeM: {
            type: "number",
            minimum: 0,
            maximum: 3,
            default: 0.3
          },
          hipValleyM: {
            type: "number",
            minimum: 0,
            maximum: 3,
            default: 0.3
          },
          obstacleM: {
            type: "number",
            minimum: 0,
            maximum: 3,
            default: 0.3
          }
        }
      },
      LayoutParams: {
        type: "object",
        required: [
          "productId",
          "setbacks"
        ],
        properties: {
          productId: {
            type: "string"
          },
          setbacks: {
            $ref: "#/components/schemas/Setbacks"
          },
          mounting: {
            type: "string",
            enum: [
              "along_slope",
              "across_slope"
            ],
            default: "along_slope"
          },
          includeFacetIds: {
            type: [
              "array",
              "null"
            ],
            description: "null = automaatne valik reeglite j\xE4rgi (vt domeenidokument 3.4)",
            items: {
              type: "string"
            }
          },
          minFacetAreaM2: {
            type: "number",
            minimum: 0,
            default: 4
          }
        }
      },
      PlacedPanel: {
        type: "object",
        required: [
          "id",
          "facetId",
          "polygon"
        ],
        properties: {
          id: {
            type: "string"
          },
          facetId: {
            type: "string"
          },
          polygon: {
            $ref: "#/components/schemas/GeoJsonPolygon"
          }
        }
      },
      FacetLayout: {
        type: "object",
        required: [
          "facetId",
          "included",
          "panelCount",
          "kwp",
          "annualKwh",
          "excludedReason"
        ],
        properties: {
          facetId: {
            type: "string"
          },
          included: {
            type: "boolean"
          },
          panelCount: {
            type: "integer"
          },
          kwp: {
            type: "number"
          },
          annualKwh: {
            type: "number"
          },
          excludedReason: {
            type: [
              "string",
              "null"
            ],
            enum: [
              "NORTH_FACING",
              "TOO_SMALL",
              "TOO_STEEP",
              "EXCLUDED_BY_USER",
              null
            ]
          }
        }
      },
      PanelLayout: {
        type: "object",
        required: [
          "id",
          "createdAt",
          "productId",
          "params",
          "panels",
          "perFacet",
          "totals",
          "production"
        ],
        properties: {
          id: {
            type: "string",
            format: "uuid"
          },
          createdAt: {
            type: "string",
            format: "date-time"
          },
          productId: {
            type: "string"
          },
          params: {
            $ref: "#/components/schemas/LayoutParams"
          },
          panels: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PlacedPanel"
            }
          },
          perFacet: {
            type: "array",
            items: {
              $ref: "#/components/schemas/FacetLayout"
            }
          },
          totals: {
            type: "object",
            required: [
              "panelCount",
              "kwp",
              "annualKwh",
              "usableAreaM2"
            ],
            properties: {
              panelCount: {
                type: "integer"
              },
              kwp: {
                type: "number"
              },
              annualKwh: {
                type: "number"
              },
              usableAreaM2: {
                type: "number"
              }
            }
          },
          production: {
            type: "object",
            required: [
              "method",
              "assumptions"
            ],
            properties: {
              method: {
                type: "string",
                enum: [
                  "pvgis",
                  "simple"
                ]
              },
              assumptions: {
                type: "string",
                description: "Inimloetav kokkuv\xF5te eeldustest (kaod, aastate vahemik jne)"
              }
            }
          }
        }
      },
      LoginRequest: {
        type: "object",
        required: [
          "email",
          "password"
        ],
        properties: {
          email: {
            type: "string",
            format: "email"
          },
          password: {
            type: "string",
            minLength: 8,
            maxLength: 200
          }
        }
      },
      StaffUser: {
        type: "object",
        required: [
          "id",
          "email",
          "name",
          "role"
        ],
        properties: {
          id: {
            type: "string",
            format: "uuid"
          },
          email: {
            type: "string",
            format: "email"
          },
          name: {
            type: "string"
          },
          role: {
            type: "string",
            enum: [
              "admin",
              "sales"
            ]
          }
        }
      },
      RefinementStatus: {
        type: "string",
        enum: [
          "queued",
          "running",
          "completed",
          "failed"
        ]
      },
      RefinementObstacle: {
        type: "object",
        description: "Takistus, mille agent leidis ortofotolt ja mida m\xF5\xF5tmises polnud",
        required: [
          "id",
          "type",
          "polygon",
          "facetId",
          "heightM",
          "confidence",
          "evidence"
        ],
        properties: {
          id: {
            type: "string",
            example: "AI1"
          },
          type: {
            $ref: "#/components/schemas/ObstacleType"
          },
          polygon: {
            $ref: "#/components/schemas/GeoJsonPolygon"
          },
          facetId: {
            type: [
              "string",
              "null"
            ]
          },
          heightM: {
            type: [
              "number",
              "null"
            ]
          },
          confidence: {
            type: "number",
            minimum: 0,
            maximum: 1
          },
          evidence: {
            type: "string",
            description: "Mida agent fotol n\xE4gi (eesti keeles)"
          }
        }
      },
      FacetFindingKind: {
        type: "string",
        enum: [
          "not_visible",
          "shape_mismatch",
          "shaded",
          "existing_panels",
          "other"
        ]
      },
      FacetFinding: {
        type: "object",
        description: "Tahk, mis ortofotoga ei klapi v\xF5i mille kohta on m\xE4rkus",
        required: [
          "facetId",
          "kind",
          "confidence",
          "evidence"
        ],
        properties: {
          facetId: {
            type: "string"
          },
          kind: {
            $ref: "#/components/schemas/FacetFindingKind"
          },
          confidence: {
            type: "number",
            minimum: 0,
            maximum: 1
          },
          evidence: {
            type: "string"
          }
        }
      },
      RefinementLayoutImpact: {
        type: "object",
        description: "Kehtiv paigutus vs sama paigutus, kui agendi takistused lisada (ei salvestata)",
        required: [
          "panelCountBefore",
          "panelCountAfter",
          "kwpBefore",
          "kwpAfter"
        ],
        properties: {
          panelCountBefore: {
            type: "integer",
            minimum: 0
          },
          panelCountAfter: {
            type: "integer",
            minimum: 0
          },
          kwpBefore: {
            type: "number"
          },
          kwpAfter: {
            type: "number"
          }
        }
      },
      RoofRefinement: {
        type: "object",
        required: [
          "id",
          "measurementId",
          "status",
          "createdAt",
          "finishedAt",
          "model",
          "imagery",
          "summary",
          "confidence",
          "obstacles",
          "facetFindings",
          "layoutImpact",
          "costUsd",
          "error"
        ],
        properties: {
          id: {
            type: "string",
            format: "uuid"
          },
          measurementId: {
            type: "string",
            format: "uuid"
          },
          status: {
            $ref: "#/components/schemas/RefinementStatus"
          },
          createdAt: {
            type: "string",
            format: "date-time"
          },
          finishedAt: {
            type: [
              "string",
              "null"
            ],
            format: "date-time"
          },
          model: {
            type: "string",
            description: "Agendi mudel, nt claude-opus-5-5"
          },
          imagery: {
            type: [
              "string",
              "null"
            ],
            description: "Pildi allikas, nt \u201EMaa- ja Ruumiamet, ortofoto (EESTIFOTO)\u201C"
          },
          summary: {
            type: [
              "string",
              "null"
            ],
            description: "Agendi kokkuv\xF5te eesti keeles"
          },
          confidence: {
            type: [
              "number",
              "null"
            ],
            minimum: 0,
            maximum: 1
          },
          obstacles: {
            type: "array",
            items: {
              $ref: "#/components/schemas/RefinementObstacle"
            }
          },
          facetFindings: {
            type: "array",
            items: {
              $ref: "#/components/schemas/FacetFinding"
            }
          },
          layoutImpact: {
            oneOf: [
              {
                $ref: "#/components/schemas/RefinementLayoutImpact"
              },
              {
                type: "null"
              }
            ]
          },
          costUsd: {
            type: [
              "number",
              "null"
            ],
            description: "Agendi sessiooni hind (hinnakirja j\xE4rgi), USD"
          },
          error: {
            type: [
              "string",
              "null"
            ]
          },
          photoIds: {
            type: "array",
            maxItems: 4,
            items: {
              type: "string",
              format: "uuid"
            },
            description: "Kliendi fotod, mida agent n\xE4gi (CC-7). Puudub, kui fotosid polnud."
          },
          refinedLayout: {
            description: "CC-9. Kehtiv paigutus uuesti arvutatud koos agendi leitud takistustega (AI-parandustega 3D-vaade).\nToodang tahu kohta skaleeritud kehtiva paigutuse kWh/kWp j\xE4rgi. Puudub, kui paigutust polnud.\n",
            oneOf: [
              {
                $ref: "#/components/schemas/PanelLayout"
              },
              {
                type: "null"
              }
            ]
          }
        }
      },
      RoofRefinementList: {
        type: "object",
        required: [
          "items"
        ],
        properties: {
          items: {
            type: "array",
            items: {
              $ref: "#/components/schemas/RoofRefinement"
            }
          }
        }
      },
      RoofPhotoUpload: {
        type: "object",
        required: [
          "photos",
          "consent"
        ],
        properties: {
          photos: {
            type: "array",
            minItems: 1,
            maxItems: 10,
            items: {
              type: "string",
              contentMediaType: "application/octet-stream"
            },
            description: "Fotofailid (JPEG, PNG, WebP, HEIC/HEIF), iga\xFCks kuni 10 MB"
          },
          consent: {
            type: "boolean",
            enum: [
              true
            ],
            description: "Klient lubab fotosid t\xF6\xF6delda (sh AI-agendil) pakkumise tegemiseks"
          },
          captures: {
            type: "array",
            maxItems: 10,
            items: {
              oneOf: [
                {
                  $ref: "#/components/schemas/RoofPhotoCapture"
                },
                {
                  type: "null"
                }
              ]
            },
            description: "CC-10, valikuline: iga foto pildistamisinfo (mis sein, kust, mis suunas). \xDCks JSON-osa\n(`application/json`), massiiv samas j\xE4rjekorras nagu `photos`; `null` fotol, mille kohta infot\npole. Kui massiiv on l\xFChem kui `photos`, pole \xFClej\xE4\xE4nud fotodel infot. Vigane kirje \u2192 422\n(`errors[].field` nt `captures[1].facingDeg`).\n"
          }
        }
      },
      PublicRoofPhoto: {
        type: "object",
        required: [
          "id",
          "createdAt"
        ],
        properties: {
          id: {
            type: "string",
            format: "uuid"
          },
          createdAt: {
            type: "string",
            format: "date-time"
          }
        }
      },
      RoofPhotoUploadResult: {
        type: "object",
        required: [
          "items",
          "photoCount",
          "maxPhotos"
        ],
        properties: {
          items: {
            type: "array",
            items: {
              $ref: "#/components/schemas/PublicRoofPhoto"
            }
          },
          photoCount: {
            type: "integer",
            minimum: 0,
            description: "P\xE4ringu fotode arv kokku p\xE4rast \xFCleslaadimist"
          },
          maxPhotos: {
            type: "integer",
            description: "Suurim lubatud fotode arv p\xE4ringu kohta (10)"
          }
        }
      },
      RoofPhoto: {
        type: "object",
        required: [
          "id",
          "createdAt",
          "expiresAt",
          "widthPx",
          "heightPx",
          "sizeBytes"
        ],
        properties: {
          id: {
            type: "string",
            format: "uuid"
          },
          createdAt: {
            type: "string",
            format: "date-time"
          },
          expiresAt: {
            type: "string",
            format: "date-time",
            description: "Foto kustutatakse p\xE4rast seda (RETENTION_MONTHS)"
          },
          widthPx: {
            type: "integer",
            minimum: 1
          },
          heightPx: {
            type: "integer",
            minimum: 1
          },
          sizeBytes: {
            type: "integer",
            minimum: 1
          },
          capture: {
            description: "CC-10, valikuline. Pildistamisinfo, kui klient selle saatis",
            oneOf: [
              {
                $ref: "#/components/schemas/RoofPhotoCapture"
              },
              {
                type: "null"
              }
            ]
          }
        }
      },
      PhotoKind: {
        type: "string",
        enum: [
          "wall",
          "corner",
          "eave",
          "roof",
          "attic",
          "other"
        ],
        description: "CC-10. Mida foto n\xE4itab:\n- `wall`: \xFCks sein otse eest;\n- `corner`: maja nurk diagonaalis, kaks seina korraga;\n- `eave`: r\xE4\xE4stas v\xF5i vihmavees\xFCsteem l\xE4hedalt;\n- `roof`: katus (nt korsten, katuseaken);\n- `attic`: p\xF6\xF6ning seest (sarikad, soojustus);\n- `other`: muu.\n"
      },
      PhotoSideSource: {
        type: "string",
        enum: [
          "guide",
          "device",
          "customer"
        ],
        description: "CC-10. Kuidas pildistatud sein m\xE4\xE4rati:\n- `guide`: klient pildistas juhendi soovitatud kohast, telefoni asukohta ega suunda ei kontrollitud;\n- `device`: telefoni asukoht ja kompass n\xE4itasid seda seina;\n- `customer`: klient valis seina plaanil ise (nt kui telefon n\xE4itas teist seina).\n"
      },
      PhotoQualityWarning: {
        type: "string",
        enum: [
          "blurry",
          "dark",
          "overexposed",
          "low_resolution"
        ],
        description: "CC-10. Brauseri kvaliteedikontrolli hoiatus, millest hoolimata klient foto saatis"
      },
      PhotoCamera: {
        type: "object",
        description: "CC-10. Telefoni andmed pildistamise hetkel (brauseri Geolocation ja DeviceOrientation, mitte EXIF).\nAsukoht on isikuandmed: see kustutatakse koos fotoga.\n",
        properties: {
          position: {
            $ref: "#/components/schemas/Position"
          },
          accuracyM: {
            type: "number",
            minimum: 0,
            description: "Asukoha t\xE4psus meetrites (Geolocation `accuracy`)"
          },
          headingDeg: {
            type: "number",
            minimum: 0,
            exclusiveMaximum: 360,
            description: "Kaamera vaatesuund, 0 = p\xF5hi, p\xE4rip\xE4eva"
          },
          pitchDeg: {
            type: "number",
            minimum: -90,
            maximum: 90,
            description: "Kaamera kalle, 0 = horisontaalne, positiivne = \xFCles"
          }
        }
      },
      RoofPhotoCapture: {
        type: "object",
        required: [
          "kind"
        ],
        description: "CC-10. \xDChe foto pildistamisinfo pildistamisjuhendist (roadmap D). Seob foto hoone k\xFCljega, et AI ja\nt\xF6\xF6taja teaksid, mida foto n\xE4itab. Seinad on p\xF5hjajoone servad WGS84-s, mitte id-d: id-d s\xF5ltuvad\nalgoritmist, joon mitte.\n",
        properties: {
          kind: {
            $ref: "#/components/schemas/PhotoKind"
          },
          spotId: {
            type: "string",
            maxLength: 40,
            description: "Pildistamiskoht juhendis (nt `W1`, `C2`). Ainult info, server seda ei kontrolli"
          },
          walls: {
            type: "array",
            maxItems: 2,
            items: {
              $ref: "#/components/schemas/GeoJsonLineString"
            },
            description: "Pildistatud sein(ad) plaanil. `wall` ja `eave` - \xFCks, `corner` - kaks"
          },
          facingDeg: {
            type: "number",
            minimum: 0,
            exclusiveMaximum: 360,
            description: "Pildistatud seina v\xE4lisnormaal (nurga korral kahe seina poolitaja), 0 = p\xF5hi, p\xE4rip\xE4eva"
          },
          sideSource: {
            $ref: "#/components/schemas/PhotoSideSource"
          },
          camera: {
            $ref: "#/components/schemas/PhotoCamera"
          },
          qualityWarnings: {
            type: "array",
            maxItems: 4,
            uniqueItems: true,
            items: {
              $ref: "#/components/schemas/PhotoQualityWarning"
            }
          }
        }
      },
      RoofPhotoList: {
        type: "object",
        required: [
          "items"
        ],
        properties: {
          items: {
            type: "array",
            items: {
              $ref: "#/components/schemas/RoofPhoto"
            }
          }
        }
      },
      ObliqueDirection: {
        type: "string",
        enum: [
          "forward",
          "backward",
          "left",
          "right",
          "k1",
          "k2",
          "unknown"
        ],
        description: "CC-11. Kaamera Fotoladu failinimest (mitme kaameraga lennul `forward` jne, muidu K1/K2)."
      },
      ObliqueWarning: {
        type: "string",
        enum: [
          "OLDER_THAN_MODEL"
        ],
        description: "CC-11. `OLDER_THAN_MODEL`: foto on vanem kui LOD2 mudel, maja ei pruugi fotol olla."
      },
      ObliquePoseSource: {
        type: "string",
        enum: [
          "corners",
          "edges",
          "search",
          "admin"
        ],
        description: "CC-11. Kust kaamera asend tuli:\n- `corners`: Fotoladu kaadri nurgad maapinnal (sageli 3\u20138 m nihkes);\n- `edges`: t\xE4psustatud LOD2 katuse servade j\xE4rgi fotol;\n- `search` (CC-14): nurgad olid kaugel nihkes, maja otsiti sama foto laiemalt v\xE4ljal\xF5ikelt \xFCles\n  (katuse kontuur servadel, sees mitte rohelus) ja v\xE4ljal\xF5ige tehti selle \xFCmber;\n- `admin`: admin parandas kl\xF5psudega.\n"
      },
      ObliquePose: {
        type: "object",
        required: [
          "source",
          "focalPx"
        ],
        description: "CC-11. Kaamera asendi kokkuv\xF5te (asend ise j\xE4\xE4b serverisse).",
        properties: {
          source: {
            $ref: "#/components/schemas/ObliquePoseSource"
          },
          focalPx: {
            type: "number",
            exclusiveMinimum: 0,
            description: "Fookus t\xE4iskaadri pikslites"
          },
          rmsPx: {
            type: "number",
            minimum: 0,
            description: "`admin`: kl\xF5psude keskmine viga v\xE4ljal\xF5ike pikslites"
          },
          edgeDistancePx: {
            type: "number",
            minimum: 0,
            description: "`corners`/`edges`: katuseservade keskmine kaugus fotoservadest v\xE4ljal\xF5ike pikslites"
          }
        }
      },
      ObliqueCrop: {
        type: "object",
        required: [
          "widthPx",
          "heightPx"
        ],
        description: "CC-11. Maja v\xE4ljal\xF5ike m\xF5\xF5dud (`GET \u2026/crop`).",
        properties: {
          widthPx: {
            type: "integer",
            minimum: 1
          },
          heightPx: {
            type: "integer",
            minimum: 1
          }
        }
      },
      ObliqueOutlinePoint: {
        type: "object",
        required: [
          "id",
          "x",
          "y"
        ],
        properties: {
          id: {
            type: "string",
            minLength: 1,
            maxLength: 40,
            description: "Katusenurga tunnus, sama mis `ObliquePoseCorrection.points[].pointId`"
          },
          x: {
            type: "number",
            description: "V\xE4ljal\xF5ike piksel vasakult"
          },
          y: {
            type: "number",
            description: "V\xE4ljal\xF5ike piksel \xFClevalt"
          }
        }
      },
      ObliqueOutline: {
        type: "object",
        required: [
          "rings",
          "points"
        ],
        description: "CC-11. LOD2 katus v\xE4ljal\xF5ikel praeguse asendiga: tahkude servad (`rings`, iga ring [[x, y], \u2026])\nja katusenurgad (`points`), mida admin saab parandamiseks valida.\n",
        properties: {
          rings: {
            type: "array",
            items: {
              type: "array",
              minItems: 3,
              items: {
                type: "array",
                minItems: 2,
                maxItems: 2,
                items: {
                  type: "number"
                }
              }
            }
          },
          points: {
            type: "array",
            items: {
              $ref: "#/components/schemas/ObliqueOutlinePoint"
            }
          }
        }
      },
      ObliquePhotoWall: {
        type: "object",
        required: [
          "wallId",
          "rank",
          "viewAngleDeg",
          "warnings"
        ],
        properties: {
          wallId: {
            type: "string"
          },
          rank: {
            type: "integer",
            minimum: 0,
            description: "0 = selle seina parim foto"
          },
          viewAngleDeg: {
            type: "number",
            minimum: 0,
            maximum: 180,
            description: "Seina v\xE4lisnormaali ja kaamera suuna vaheline nurk"
          },
          warnings: {
            type: "array",
            items: {
              $ref: "#/components/schemas/ObliqueWarning"
            }
          }
        }
      },
      ObliquePhoto: {
        type: "object",
        required: [
          "id",
          "sourceId",
          "takenOn",
          "credit",
          "direction",
          "viewAzimuthDeg",
          "flightAltitudeM",
          "walls"
        ],
        properties: {
          id: {
            type: "string",
            format: "uuid"
          },
          sourceId: {
            type: "string",
            description: "Fotoladu foto id"
          },
          takenOn: {
            type: "string",
            format: "date"
          },
          credit: {
            type: "string",
            description: 'Viide pildi juurde, nt "Kaldaerofoto 2024-05-08, Maa- ja Ruumiamet"'
          },
          direction: {
            $ref: "#/components/schemas/ObliqueDirection"
          },
          viewAzimuthDeg: {
            type: "number",
            minimum: 0,
            maximum: 360,
            description: "Kuhu kaamera vaatab (0 = p\xF5hi, p\xE4rip\xE4eva)"
          },
          flightAltitudeM: {
            type: "number",
            minimum: 0
          },
          walls: {
            type: "array",
            description: "Seinad, mida foto n\xE4itab",
            items: {
              $ref: "#/components/schemas/ObliquePhotoWall"
            }
          },
          crop: {
            description: "Maja v\xE4ljal\xF5ige; `null`, kui seda fotot v\xE4lja ei l\xF5igatud",
            oneOf: [
              {
                $ref: "#/components/schemas/ObliqueCrop"
              },
              {
                type: "null"
              }
            ]
          },
          pose: {
            oneOf: [
              {
                $ref: "#/components/schemas/ObliquePose"
              },
              {
                type: "null"
              }
            ]
          },
          outline: {
            description: "LOD2 katus v\xE4ljal\xF5ikel; `null` ilma asendita",
            oneOf: [
              {
                $ref: "#/components/schemas/ObliqueOutline"
              },
              {
                type: "null"
              }
            ]
          }
        }
      },
      ObliqueWall: {
        type: "object",
        required: [
          "id",
          "facingDeg",
          "line",
          "photoIds"
        ],
        properties: {
          id: {
            type: "string"
          },
          facingDeg: {
            type: "number",
            minimum: 0,
            maximum: 360,
            description: "Seina v\xE4lisnormaal (0 = p\xF5hi, p\xE4rip\xE4eva)"
          },
          line: {
            $ref: "#/components/schemas/GeoJsonLineString"
          },
          photoIds: {
            type: "array",
            description: "`ObliquePhoto.id`, parim esimesena",
            items: {
              type: "string",
              format: "uuid"
            }
          }
        }
      },
      ObliquePhotoList: {
        type: "object",
        required: [
          "fetchedAt",
          "attribution",
          "licenceUrl",
          "walls",
          "items"
        ],
        properties: {
          fetchedAt: {
            description: "Millal Fotoladult k\xFCsiti; `null`, kui pole veel k\xFCsitud",
            oneOf: [
              {
                type: "string",
                format: "date-time"
              },
              {
                type: "null"
              }
            ]
          },
          attribution: {
            type: "string",
            description: 'Andmete omanik, "Maa- ja Ruumiamet"'
          },
          licenceUrl: {
            type: "string",
            format: "uri"
          },
          walls: {
            type: "array",
            items: {
              $ref: "#/components/schemas/ObliqueWall"
            }
          },
          items: {
            type: "array",
            items: {
              $ref: "#/components/schemas/ObliquePhoto"
            }
          }
        }
      },
      ObliquePoseCorrection: {
        type: "object",
        required: [
          "points"
        ],
        properties: {
          points: {
            type: "array",
            minItems: 4,
            maxItems: 12,
            items: {
              type: "object",
              required: [
                "pointId",
                "x",
                "y"
              ],
              properties: {
                pointId: {
                  type: "string",
                  minLength: 1,
                  maxLength: 40
                },
                x: {
                  type: "number"
                },
                y: {
                  type: "number"
                }
              }
            }
          }
        }
      },
      FacadeAccuracy: {
        type: "string",
        enum: [
          "measured",
          "approximate"
        ],
        description: "`measured`: foto seina neli nurka sirgestati LOD2 seinale; `approximate`: hinnang."
      },
      FacadeImageKind: {
        type: "string",
        enum: [
          "customer",
          "oblique"
        ],
        description: "Kust seina info tuli: kliendi foto v\xF5i Maa- ja Ruumiameti kaldaerofoto (A3)."
      },
      FacadeOpening: {
        type: "object",
        required: [
          "kind",
          "centerAlong",
          "width",
          "sill",
          "height"
        ],
        properties: {
          kind: {
            type: "string",
            enum: [
              "window",
              "door"
            ]
          },
          centerAlong: {
            type: "number",
            minimum: 0,
            maximum: 1,
            description: "Keskpunkt 0\u20131 seina alguspunktist (`start`) l\xF5pu (`end`) poole"
          },
          width: {
            type: "number",
            minimum: 0,
            maximum: 1,
            description: "Osa seina pikkusest"
          },
          sill: {
            type: "number",
            minimum: 0,
            maximum: 1,
            description: "Osa seina k\xF5rgusest maapinnast; uksel 0"
          },
          height: {
            type: "number",
            minimum: 0,
            maximum: 1,
            description: "Osa seina k\xF5rgusest"
          },
          gable: {
            type: "boolean",
            description: "Aken viilkolmnurgas, r\xE4\xE4stast k\xF5rgemal"
          }
        }
      },
      FacadeEave: {
        type: "object",
        required: [
          "edgeKey",
          "overhangM"
        ],
        description: "Fotodelt m\xF5\xF5detud r\xE4\xE4sta \xFCleulatus \xFChe katuseserva all (horisontaalne kaugus katuse v\xE4lisservast seinani).\nOn m\xF5\xF5tmise `Edge.overhangM` ees (CC-16).\n",
        properties: {
          edgeKey: {
            type: "string",
            description: "R\xE4\xE4staserva v\xF5ti 3D-vaates (sorteeritud tippude v\xF5tmed, `|` vahel)"
          },
          overhangM: {
            type: "number",
            minimum: 0
          }
        }
      },
      FacadeShelter: {
        type: "object",
        required: [
          "wallId",
          "edgeKey",
          "centerAlong",
          "width",
          "depthM",
          "heightM"
        ],
        description: "Seina k\xFClge kinnitatud varikatus v\xF5i veranda katus. Kui `heightM` on sama kui katuse serv selle seina\nkohal (\xB10,3 m) v\xF5i `width` \u2265 0,7, on see katusealune: sein taandub `depthM` v\xF5rra ja serva alla j\xE4\xE4vad\npostid. \xDChel seinal v\xF5ib olla mitu katusealust (CC-13).\n",
        properties: {
          wallId: {
            type: "string"
          },
          edgeKey: {
            type: "string"
          },
          centerAlong: {
            type: "number",
            minimum: 0,
            maximum: 1
          },
          width: {
            type: "number",
            minimum: 0,
            maximum: 1
          },
          depthM: {
            type: "number",
            minimum: 0
          },
          heightM: {
            type: "number",
            minimum: 0
          }
        }
      },
      FacadeWall: {
        type: "object",
        required: [
          "id",
          "start",
          "end",
          "lengthM",
          "heightM",
          "facingDeg",
          "openings"
        ],
        properties: {
          id: {
            type: "string"
          },
          start: {
            $ref: "#/components/schemas/Position"
          },
          end: {
            $ref: "#/components/schemas/Position"
          },
          lengthM: {
            type: "number",
            minimum: 0
          },
          heightM: {
            type: "number",
            minimum: 0,
            description: "K\xF5rgus r\xE4\xE4stani"
          },
          facingDeg: {
            type: "number",
            minimum: 0,
            maximum: 360,
            description: "V\xE4lisnormaal (0 = p\xF5hi, p\xE4rip\xE4eva)"
          },
          openings: {
            type: "array",
            items: {
              $ref: "#/components/schemas/FacadeOpening"
            }
          },
          accuracy: {
            $ref: "#/components/schemas/FacadeAccuracy"
          },
          open: {
            type: "boolean",
            description: "R\xE4\xE4sta all on veranda (postid, mitte sein)"
          },
          color: {
            type: "string",
            description: "CC-13. Selle seina v\xE4rv `#rrggbb`, kui see erineb `wallColor`-ist (nt must sissep\xE4\xE4sumaht)"
          },
          groundM: {
            type: "number",
            description: "CC-15. Maapinna k\xF5rgus selle seina juures mudeli nullist (LOD2 maapind = hoone madalaim punkt), meetrites.\nKaldus krundil on see seinati erinev; puudub = 0. Avade `sill` ja `height` j\xE4\xE4vad seina k\xF5rguse murdosaks\nmudeli nullist, nii et maapinna all olev seinaosa j\xE4\xE4b 3D-vaates maapinna sisse.\n"
          },
          sources: {
            type: "array",
            items: {
              $ref: "#/components/schemas/FacadeImageKind"
            }
          }
        }
      },
      FacadeAppearance: {
        type: "object",
        required: [
          "summary",
          "confidence",
          "note",
          "wallColor",
          "roofColor",
          "eaveOverhangM",
          "photoCount",
          "walls"
        ],
        description: "CC-12. Fassaadi lugemise tulemus. LOD2 j\xE4\xE4b m\xF5\xF5detud katuseks; fotod annavad v\xE4rvi, avad, r\xE4\xE4sta ja\nvarikatused.\n",
        properties: {
          summary: {
            type: "string",
            description: "Kokkuv\xF5te eesti keeles (ilma aadressi ja inimesteta)"
          },
          confidence: {
            type: "number",
            minimum: 0,
            maximum: 1
          },
          note: {
            type: "string"
          },
          wallColor: {
            type: "string",
            description: "Seina v\xE4rv, `#rrggbb`"
          },
          roofColor: {
            type: "string",
            description: "Katuse v\xE4rv, `#rrggbb`"
          },
          eaveOverhangM: {
            type: "number",
            minimum: 0,
            description: "R\xE4\xE4sta \xFCleulatus, kui servap\xF5hist m\xF5\xF5tu pole"
          },
          eaves: {
            type: "array",
            items: {
              $ref: "#/components/schemas/FacadeEave"
            }
          },
          shelters: {
            type: "array",
            items: {
              $ref: "#/components/schemas/FacadeShelter"
            }
          },
          photoCount: {
            type: "integer",
            minimum: 0
          },
          walls: {
            type: "array",
            items: {
              $ref: "#/components/schemas/FacadeWall"
            }
          }
        }
      }
    }
  }
};

// src/index.ts
var openapiDocument = openapi_default;
var CONTRACT_VERSION = openapi_default.info.version;
function createApiClient(baseUrl, options = {}) {
  return createClient({ baseUrl, ...options });
}

export {
  openapiDocument,
  CONTRACT_VERSION,
  createApiClient
};
