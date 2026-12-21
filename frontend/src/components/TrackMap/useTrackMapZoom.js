import { useCallback, useEffect, useRef, useState } from 'react';
import * as d3Selection from 'd3-selection';
import { zoom as d3Zoom, zoomIdentity } from 'd3-zoom';
import { computeAdaptiveCarScale, computeZoomVisuals } from './mapScale';

/**
 * Owns the d3-zoom behavior, container width measurement, zoom state and the
 * live auto-centering effect for the track map.
 */
export function useTrackMapZoom({ svgData, isLive, mapMode, setMapMode, trackBounds, carState }) {
  const svgRef = useRef(null);
  const gRef = useRef(null);
  const containerRef = useRef(null);
  const zoomKRef = useRef(1);
  const [zoomK, setZoomK] = useState(1);
  const [containerWidth, setContainerWidth] = useState(500);
  const zoomBehaviorRef = useRef(null);

  const isLiveRef = useRef(isLive);
  useEffect(() => {
    isLiveRef.current = isLive;
  }, [isLive]);

  // Measure actual container pixel width for accurate physical map scale
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setContainerWidth(entry.contentRect.width);
        }
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  const getAdaptiveCarScale = useCallback((k, svgDataObj, contWidth) => {
    return computeAdaptiveCarScale({
      zoomK: k,
      svgData: svgDataObj,
      containerWidth: contWidth,
      mapMode,
      trackBounds,
    });
  }, [mapMode, trackBounds]);

  const handleMapModeChange = useCallback((newMode) => {
    setMapMode(newMode);
    if (svgRef.current && zoomBehaviorRef.current) {
      d3Selection.select(svgRef.current).call(zoomBehaviorRef.current.transform, zoomIdentity);
      zoomKRef.current = 1;
      setZoomK(1);
    }
  }, [setMapMode]);

  useEffect(() => {
    if (!svgRef.current || !gRef.current || !svgData) return;

    const svg = d3Selection.select(svgRef.current);

    if (!zoomBehaviorRef.current) {
      zoomBehaviorRef.current = d3Zoom()
        .scaleExtent([0.1, 30])
        .filter((event) => {
          if (event.type === 'wheel') return true;
          if (isLiveRef.current) return false; // Disable panning in live mode
          return !event.ctrlKey && event.button !== 2; // Default D3 behavior
        })
        .wheelDelta((event) => {
          // Default d3 wheelDelta formula multiplied by 2 for doubled sensitivity
          return -event.deltaY * (event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002) * 2;
        })
        .on('zoom', (event) => {
          const { transform } = event;
          zoomKRef.current = transform.k;
          setZoomK(transform.k);
          d3Selection.select(gRef.current).attr('transform', transform);

          const visuals = computeZoomVisuals(transform.k);
          if (gRef.current) {
            gRef.current.style.setProperty('--path-stroke', visuals.pathStroke);
            gRef.current.style.setProperty('--circle-stroke', visuals.circleStroke);
            gRef.current.style.setProperty('--circle-r', visuals.circleR);

            const carScale = getAdaptiveCarScale(transform.k, svgData, containerWidth);
            gRef.current.style.setProperty('--car-scale', carScale);
          }
        });

      svg.call(zoomBehaviorRef.current);
    }

    // Set initial scale properties based on current zoom level
    if (gRef.current && svgData) {
      const k = zoomKRef.current || 1;
      const visuals = computeZoomVisuals(k);
      const carScale = getAdaptiveCarScale(k, svgData, containerWidth);

      gRef.current.style.setProperty('--path-stroke', visuals.pathStroke);
      gRef.current.style.setProperty('--circle-stroke', visuals.circleStroke);
      gRef.current.style.setProperty('--circle-r', visuals.circleR);
      gRef.current.style.setProperty('--car-scale', carScale);
    }

    // Initial center is handled by viewBox, reset zoom when track layout changes or leaving live mode
    if (!isLive) {
      svg.call(zoomBehaviorRef.current.transform, zoomIdentity);
    }

    // Cleanup on unmount
    return () => {
      svg.on('.zoom', null);
      zoomBehaviorRef.current = null;
    };
  }, [svgData, isLive, containerWidth, getAdaptiveCarScale]);

  // Auto-center map on car during live telemetry
  useEffect(() => {
    if (isLive && carState.isValid && svgRef.current && zoomBehaviorRef.current && svgData) {
      const svg = d3Selection.select(svgRef.current);
      const k = zoomKRef.current;
      const tx = svgData.vbWidth / 2 - carState.x * k;
      const ty = svgData.vbHeight / 2 - carState.y * k;

      svg.call(zoomBehaviorRef.current.transform, zoomIdentity.translate(tx, ty).scale(k));
    }
  }, [carState.x, carState.y, carState.isValid, isLive, svgData]);

  return { svgRef, gRef, containerRef, zoomK, containerWidth, handleMapModeChange };
}
