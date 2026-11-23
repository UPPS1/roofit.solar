import * as openapi_fetch from 'openapi-fetch';
import { ClientOptions } from 'openapi-fetch';
import { c as components, p as paths } from './schema.d-dnR45YgN.js';
export { o as operations } from './schema.d-dnR45YgN.js';

type AddressSuggestion = components['schemas']['AddressSuggestion'];
type BuildingCandidate = components['schemas']['BuildingCandidate'];
type BuildingInfo = components['schemas']['BuildingInfo'];
type BuildingRoof = components['schemas']['BuildingRoof'];
type Consent = components['schemas']['Consent'];
type Contact = components['schemas']['Contact'];
type CreateRoofRequest = components['schemas']['CreateRoofRequest'];
type CreateRoofRequestResponse = components['schemas']['CreateRoofRequestResponse'];
type DataSource = components['schemas']['DataSource'];
type Drainage = components['schemas']['Drainage'];
type Edge = components['schemas']['Edge'];
type EdgeLengths = components['schemas']['EdgeLengths'];
type EdgeType = components['schemas']['EdgeType'];
type Facet = components['schemas']['Facet'];
type FacetFinding = components['schemas']['FacetFinding'];
type FacetFindingKind = components['schemas']['FacetFindingKind'];
type FacetLayout = components['schemas']['FacetLayout'];
type GeoJsonLineString = components['schemas']['GeoJsonLineString'];
type GeoJsonPolygon = components['schemas']['GeoJsonPolygon'];
type GutterRun = components['schemas']['GutterRun'];
type LayoutParams = components['schemas']['LayoutParams'];
type LoginRequest = components['schemas']['LoginRequest'];
type MeasurementError = components['schemas']['MeasurementError'];
type MeasurementStatus = components['schemas']['MeasurementStatus'];
type ObliqueCrop = components['schemas']['ObliqueCrop'];
type ObliqueDirection = components['schemas']['ObliqueDirection'];
type ObliqueOutline = components['schemas']['ObliqueOutline'];
type ObliqueOutlinePoint = components['schemas']['ObliqueOutlinePoint'];
type ObliquePhoto = components['schemas']['ObliquePhoto'];
type ObliquePhotoList = components['schemas']['ObliquePhotoList'];
type ObliquePhotoWall = components['schemas']['ObliquePhotoWall'];
type ObliquePose = components['schemas']['ObliquePose'];
type ObliquePoseCorrection = components['schemas']['ObliquePoseCorrection'];
type ObliquePoseSource = components['schemas']['ObliquePoseSource'];
type ObliqueWall = components['schemas']['ObliqueWall'];
type ObliqueWarning = components['schemas']['ObliqueWarning'];
type Obstacle = components['schemas']['Obstacle'];
type ObstacleType = components['schemas']['ObstacleType'];
type Orientation = components['schemas']['Orientation'];
type PanelLayout = components['schemas']['PanelLayout'];
type PhotoCamera = components['schemas']['PhotoCamera'];
type PhotoKind = components['schemas']['PhotoKind'];
type PhotoQualityWarning = components['schemas']['PhotoQualityWarning'];
type PhotoSideSource = components['schemas']['PhotoSideSource'];
type PlacedPanel = components['schemas']['PlacedPanel'];
type Position = components['schemas']['Position'];
type Problem = components['schemas']['Problem'];
type Product = components['schemas']['Product'];
type PublicRoofPhoto = components['schemas']['PublicRoofPhoto'];
type PublicRoofRequest = components['schemas']['PublicRoofRequest'];
type PublicRoofView = components['schemas']['PublicRoofView'];
type RefinementLayoutImpact = components['schemas']['RefinementLayoutImpact'];
type RefinementObstacle = components['schemas']['RefinementObstacle'];
type RefinementStatus = components['schemas']['RefinementStatus'];
type RoofMeasurement = components['schemas']['RoofMeasurement'];
type RoofPhoto = components['schemas']['RoofPhoto'];
type RoofPhotoCapture = components['schemas']['RoofPhotoCapture'];
type RoofPhotoList = components['schemas']['RoofPhotoList'];
type RoofPhotoUpload = components['schemas']['RoofPhotoUpload'];
type RoofPhotoUploadResult = components['schemas']['RoofPhotoUploadResult'];
type RoofRefinement = components['schemas']['RoofRefinement'];
type RoofRefinementList = components['schemas']['RoofRefinementList'];
type RoofRequestDetail = components['schemas']['RoofRequestDetail'];
type RoofRequestList = components['schemas']['RoofRequestList'];
type RoofRequestListItem = components['schemas']['RoofRequestListItem'];
type RoofSummary = components['schemas']['RoofSummary'];
type RoofTotals = components['schemas']['RoofTotals'];
type SalesStatus = components['schemas']['SalesStatus'];
type Setbacks = components['schemas']['Setbacks'];
type StaffUser = components['schemas']['StaffUser'];
type StartBuildingRefinement = components['schemas']['StartBuildingRefinement'];
type UpdateRoofRequest = components['schemas']['UpdateRoofRequest'];
type ValidationProblem = components['schemas']['ValidationProblem'];
type Warning = components['schemas']['Warning'];
type WarningCode = components['schemas']['WarningCode'];

/** Parsed OpenAPI document, for request/response validation (backend) and fixture tests. */
declare const openapiDocument: Record<string, unknown>;
/** Contract version (`info.version` in openapi.yaml). */
declare const CONTRACT_VERSION: string;
/**
 * Typed fetch client for the API. The web app uses `createApiClient('/api')`
 * (Next rewrites /api/* to the backend); tests and scripts can pass a full URL.
 */
declare function createApiClient(baseUrl: string, options?: Omit<ClientOptions, 'baseUrl'>): openapi_fetch.Client<paths, `${string}/${string}`>;
type ApiClient = ReturnType<typeof createApiClient>;

export { type AddressSuggestion, type ApiClient, type BuildingCandidate, type BuildingInfo, type BuildingRoof, CONTRACT_VERSION, type Consent, type Contact, type CreateRoofRequest, type CreateRoofRequestResponse, type DataSource, type Drainage, type Edge, type EdgeLengths, type EdgeType, type Facet, type FacetFinding, type FacetFindingKind, type FacetLayout, type GeoJsonLineString, type GeoJsonPolygon, type GutterRun, type LayoutParams, type LoginRequest, type MeasurementError, type MeasurementStatus, type ObliqueCrop, type ObliqueDirection, type ObliqueOutline, type ObliqueOutlinePoint, type ObliquePhoto, type ObliquePhotoList, type ObliquePhotoWall, type ObliquePose, type ObliquePoseCorrection, type ObliquePoseSource, type ObliqueWall, type ObliqueWarning, type Obstacle, type ObstacleType, type Orientation, type PanelLayout, type PhotoCamera, type PhotoKind, type PhotoQualityWarning, type PhotoSideSource, type PlacedPanel, type Position, type Problem, type Product, type PublicRoofPhoto, type PublicRoofRequest, type PublicRoofView, type RefinementLayoutImpact, type RefinementObstacle, type RefinementStatus, type RoofMeasurement, type RoofPhoto, type RoofPhotoCapture, type RoofPhotoList, type RoofPhotoUpload, type RoofPhotoUploadResult, type RoofRefinement, type RoofRefinementList, type RoofRequestDetail, type RoofRequestList, type RoofRequestListItem, type RoofSummary, type RoofTotals, type SalesStatus, type Setbacks, type StaffUser, type StartBuildingRefinement, type UpdateRoofRequest, type ValidationProblem, type Warning, type WarningCode, components, createApiClient, openapiDocument, paths };
