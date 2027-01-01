import { useEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { markersInDrawingOrder } from "../../viewModels/placesMap.viewModel.js";
import type {
  PlaceMarkerViewModel,
  PlacesMapViewModel,
} from "../../viewModels/placesMap.viewModel.js";
import { loadCaop2025Topology, outlinePathsOf } from "./outlinePaths.js";
import type { OutlinePaths } from "./outlinePaths.js";
import type { MapPoint } from "./projectFromCompany.js";
import { projectFromCompany } from "./projectFromCompany.js";

const MIN_ZOOM = 1;
const MAX_ZOOM = 8;
const BUTTON_ZOOM_STEP = 1.5;
const WHEEL_ZOOM_STEP = 1.2;

const DRAG_THRESHOLD_PX = 4;

const controlButton =
  "m-0 cursor-pointer rounded-[7px] border border-line bg-panel2 px-2 py-0.5 text-xs text-fg hover:border-accent";

function fitOf(map: PlacesMapViewModel) {
  const xs = [-map.radiusKm, map.radiusKm, ...map.markers.map((marker) => marker.x)];
  const ys = [-map.radiusKm, map.radiusKm, ...map.markers.map((marker) => marker.y)];
  const west = Math.min(...xs);
  const east = Math.max(...xs);
  const south = Math.min(...ys);
  const north = Math.max(...ys);
  const margin = 1.15;

  return {
    center: { x: (west + east) / 2, y: (south + north) / 2 },
    size: Math.max(east - west, north - south, 1) * margin,
  };
}

type MapDrag = {
  readonly x: number;
  readonly y: number;
  readonly center: MapPoint;
  readonly pointerId: number;
  moving: boolean;
};

function radiusOf(marker: PlaceMarkerViewModel, width: number) {
  const share = marker.empty ? 0.011 : Math.min(0.06, 0.011 + 0.0045 * Math.sqrt(marker.lotes));

  return share * width;
}

function showsEdgeLabel(marker: PlaceMarkerViewModel, zoom: number) {
  return marker.edgeLabel !== null && (marker.selected || zoom >= 2);
}

function MarkerView({
  marker,
  width,
  zoom,
  onToggle,
}: {
  marker: PlaceMarkerViewModel;
  width: number;
  zoom: number;
  onToggle: (placeId: string) => void;
}) {
  const radius = radiusOf(marker, width);
  const fill = marker.selected ? "fill-accent" : marker.empty ? "fill-none" : "fill-panel";

  return (
    <g
      role="button"
      tabIndex={-1}
      aria-pressed={marker.selected}
      aria-label={marker.label}
      data-map-marker={marker.id}
      data-lotes={marker.lotes}
      data-inside-radius={marker.edgeLabel === null}
      className="cursor-pointer"
      onClick={() => onToggle(marker.id)}
    >
      <title>{marker.label}</title>
      <circle
        cx={marker.x}
        cy={marker.y}
        r={radius}
        className={`${fill} stroke-fg`}
        strokeWidth={1.2}
        vectorEffect="non-scaling-stroke"
        strokeDasharray={marker.empty ? "3 3" : undefined}
      />
      {showsEdgeLabel(marker, zoom) ? (
        <text
          x={marker.x + radius + width * 0.01}
          y={marker.y + width * 0.01}
          fontSize={width * 0.028}
          className="fill-muted stroke-canvas"
          strokeWidth={width * 0.006}
          paintOrder="stroke"
          pointerEvents="none"
        >
          {marker.edgeLabel}
        </text>
      ) : null}
    </g>
  );
}

type OutlineState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly paths: OutlinePaths }
  | { readonly kind: "failed" };

export function PlacesMap({
  map,
  location,
  companyLabel,
  onToggle,
}: {
  map: PlacesMapViewModel;
  location: { readonly latitude: number; readonly longitude: number };
  companyLabel: string;
  onToggle: (placeId: string) => void;
}) {
  const { latitude, longitude } = location;
  const fit = fitOf(map);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [center, setCenter] = useState<MapPoint>(fit.center);
  const [outline, setOutline] = useState<OutlineState>({ kind: "loading" });
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<MapDrag | null>(null);

  const dragged = useRef(false);

  useEffect(() => {
    let current = true;
    const project = projectFromCompany({ latitude, longitude });

    setOutline({ kind: "loading" });

    loadCaop2025Topology().then(
      (topology) => {
        if (current) setOutline({ kind: "ready", paths: outlinePathsOf(topology, project) });
      },
      () => {
        if (current) setOutline({ kind: "failed" });
      },
    );

    return () => {
      current = false;
    };
  }, [latitude, longitude]);

  useEffect(() => {
    const svg = svgRef.current;

    if (svg === null) return;

    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const factor = event.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP;

      setZoom((current) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current * factor)));
    }

    svg.addEventListener("wheel", onWheel, { passive: false });

    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  const width = fit.size / zoom;
  const viewBox = `${center.x - width / 2} ${center.y - width / 2} ${width} ${width}`;
  const fitViewBox = `${fit.center.x - fit.size / 2} ${fit.center.y - fit.size / 2} ${fit.size} ${fit.size}`;
  const inTree = new Set(map.markers.map((marker) => marker.id));
  const companyMark = width * 0.02;

  function zoomBy(factor: number) {
    setZoom((current) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current * factor)));
  }

  function startDrag(event: ReactPointerEvent<SVGSVGElement>) {
    dragged.current = false;
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      center,
      pointerId: event.pointerId,
      moving: false,
    };
  }

  function moveDrag(event: ReactPointerEvent<SVGSVGElement>) {
    const start = drag.current;
    const svg = svgRef.current;

    if (start === null || svg === null) return;

    if (event.buttons === 0) {
      endDrag();

      return;
    }

    if (!start.moving) {
      const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);

      if (distance < DRAG_THRESHOLD_PX) return;

      start.moving = true;
      dragged.current = true;
      svg.setPointerCapture(start.pointerId);
    }

    const unitsPerPixel = width / svg.getBoundingClientRect().width;

    setCenter({
      x: start.center.x - (event.clientX - start.x) * unitsPerPixel,
      y: start.center.y - (event.clientY - start.y) * unitsPerPixel,
    });
  }

  function endDrag() {
    drag.current = null;
  }

  function stopClickAfterDrag(event: ReactMouseEvent<SVGSVGElement>) {
    if (!dragged.current) return;

    dragged.current = false;
    event.stopPropagation();
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Vista do mapa" className="flex gap-1.5">
          <button type="button" className={controlButton} onClick={() => zoomBy(BUTTON_ZOOM_STEP)}>
            +
          </button>
          <button
            type="button"
            className={controlButton}
            onClick={() => zoomBy(1 / BUTTON_ZOOM_STEP)}
          >
            −
          </button>
          <button
            type="button"
            className={controlButton}
            onClick={() => {
              setZoom(MIN_ZOOM);
              setCenter(fit.center);
            }}
          >
            Repor
          </button>
        </div>
      </div>
      <svg
        ref={svgRef}
        viewBox={viewBox}
        role="group"
        aria-label="Mapa dos locais"
        data-view-box={viewBox}
        data-fit-view-box={fitViewBox}
        data-zoom={zoom}
        className="aspect-square w-full max-w-[28rem] touch-none rounded-lg border border-line bg-canvas select-none"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onClickCapture={stopClickAfterDrag}
      >
        {outline.kind === "ready" ? (
          <g data-map-outline>
            {[...outline.paths.concelhos].map(([code, d]) => (
              <path
                key={code}
                d={d}
                data-map-concelho={code}
                className={
                  inTree.has(code) ? "fill-accent/15 stroke-line" : "fill-none stroke-line"
                }
                strokeWidth={0.8}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path
              d={outline.paths.distritos}
              data-map-border
              className="fill-none stroke-muted"
              strokeWidth={1.6}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ) : null}
        <circle
          cx={0}
          cy={0}
          r={map.radiusKm}
          role="img"
          aria-label={`Raio de pesquisa de ${map.radiusKm} km`}
          data-map-radius={map.radiusKm}
          className="fill-none stroke-accent"
          strokeWidth={1.4}
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
        />
        <g role="img" aria-label={`Empresa em ${companyLabel}`} data-map-company>
          <path
            d={`M0 ${-companyMark} L${companyMark} 0 L0 ${companyMark} L${-companyMark} 0 Z`}
            className="fill-fg"
          />
        </g>
        {markersInDrawingOrder(map.markers).map((marker) => (
          <MarkerView
            key={marker.id}
            marker={marker}
            width={width}
            zoom={zoom}
            onToggle={onToggle}
          />
        ))}
      </svg>
      {outline.kind === "failed" ? (
        <p role="alert" className="text-xs text-amber">
          Não foi possível carregar o mapa.
        </p>
      ) : null}
      <p className="text-xs text-muted">{map.attribution}</p>
    </div>
  );
}
