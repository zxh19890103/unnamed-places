import * as THREE from 'three';
import { getPosition } from 'suncalc';
import type { LatLng } from '@/calc/types';

export const DEFAULT_DAYTIME = '13:40';

function parseDaytime(timeStr: string): { elevation: number; azimuth: number } {
  const [hours, minutes] = timeStr.split(':').map(Number);
  const decimalHours = hours + (minutes || 0) / 60;
  const solarNoon = 12;
  const hoursFromNoon = decimalHours - solarNoon;
  const maxElevation = 70;
  const elevation = maxElevation - Math.abs(hoursFromNoon) * 9;
  const azimuth = 180 + hoursFromNoon * 15;
  return { elevation, azimuth };
}

/**
 * Solar Elevation Color Spline
 * Keyframes mapping solar elevation angle (degrees) to realistic atmospheric colors:
 * - sunColor: Direct sunlight color illuminating terrain, water, and clouds
 * - sunAmbient: Ambient sky/indirect fill in valleys and non-sunlit slopes
 * - coronaColor: Golden outer glow for the sun disc
 * - flareColor: Atmospheric scattering aura around the sun
 * - skyZenith: Upper atmosphere dome zenith color
 * - skyHorizon: Lower atmosphere horizon color
 * - skyHaze: Soft ambient haze rim at the ground edge
 */
export interface SolarColorKeyframe {
  elevation: number;
  sunColor: string;
  sunAmbient: string;
  coronaColor: string;
  flareColor: string;
  skyZenith: string;
  skyHorizon: string;
  skyHaze: string;
}

export const SOLAR_COLOR_KEYFRAMES: readonly SolarColorKeyframe[] = [
  {
    elevation: -18,
    sunColor: '#374d72',
    sunAmbient: '#566caa',
    coronaColor: '#162b49',
    flareColor: '#142640',
    skyZenith: '#0d192e',
    skyHorizon: '#1d304c',
    skyHaze: '#233752',
  },
  {
    elevation: -6,
    sunColor: '#5878a4',
    sunAmbient: '#6c86bf',
    coronaColor: '#435f80',
    flareColor: '#304c6f',
    skyZenith: '#1b2c47',
    skyHorizon: '#395675',
    skyHaze: '#354f6e',
  },
  {
    elevation: 0, // Sunset / Sunrise at horizon
    sunColor: '#ff4d17',
    sunAmbient: '#384260',
    coronaColor: '#ff7b29',
    flareColor: '#d92b00',
    skyZenith: '#1e2942',
    skyHorizon: '#ff6e38',
    skyHaze: '#ffb05c',
  },
  {
    elevation: 6, // Golden hour (early sunset / dawn)
    sunColor: '#ff8533',
    // Satellite imagery already contains shadows; avoid multiplying them by near-night fill.
    sunAmbient: '#7890ad',
    coronaColor: '#ffad42',
    flareColor: '#ff5511',
    skyZenith: '#537797',
    skyHorizon: '#ffbd85',
    skyHaze: '#ffdda3',
  },
  {
    elevation: 16, // Low afternoon / early morning sun
    sunColor: '#ffc066',
    sunAmbient: '#7c98b5',
    coronaColor: '#ffd175',
    flareColor: '#ff8426',
    skyZenith: '#659bd0',
    skyHorizon: '#fbe5c4',
    skyHaze: '#ffffff',
  },
  {
    elevation: 32, // Mid afternoon / mid morning
    sunColor: '#fff0d4',
    sunAmbient: '#7e9cb8',
    coronaColor: '#ffe299',
    flareColor: '#ffa84d',
    skyZenith: '#6ba4db',
    skyHorizon: '#ebf5ff',
    skyHaze: '#ffffff',
  },
  {
    elevation: 60, // High noon zenith
    sunColor: '#fffdf5',
    sunAmbient: '#8ab4d8',
    coronaColor: '#fff4cc',
    flareColor: '#ffc266',
    skyZenith: '#7ab6ea',
    skyHorizon: '#edf7ff',
    skyHaze: '#ffffff',
  },
];

type SolarColors = {
  sunColor: THREE.Color;
  sunAmbient: THREE.Color;
  coronaColor: THREE.Color;
  flareColor: THREE.Color;
  skyZenith: THREE.Color;
  skyHorizon: THREE.Color;
  skyHaze: THREE.Color;
};

function computeSolarColors(
  elevationDeg: number,
  keyframes: readonly SolarColorKeyframe[] = SOLAR_COLOR_KEYFRAMES,
): SolarColors {
  const elev = elevationDeg;
  const colors = (frame: SolarColorKeyframe): SolarColors => ({
    sunColor: new THREE.Color(frame.sunColor),
    sunAmbient: new THREE.Color(frame.sunAmbient),
    coronaColor: new THREE.Color(frame.coronaColor),
    flareColor: new THREE.Color(frame.flareColor),
    skyZenith: new THREE.Color(frame.skyZenith),
    skyHorizon: new THREE.Color(frame.skyHorizon),
    skyHaze: new THREE.Color(frame.skyHaze),
  });

  // Find adjacent keyframes
  if (elev <= keyframes[0].elevation) {
    return colors(keyframes[0]);
  }

  const lastIndex = keyframes.length - 1;
  if (elev >= keyframes[lastIndex].elevation) {
    return colors(keyframes[lastIndex]);
  }

  let i = 0;
  while (i < lastIndex && keyframes[i + 1].elevation < elev) {
    i += 1;
  }

  const kf0 = keyframes[i];
  const kf1 = keyframes[i + 1];
  const t = (elev - kf0.elevation) / (kf1.elevation - kf0.elevation);
  const smoothT = t * t * (3 - 2 * t);

  const lower = colors(kf0);
  const upper = colors(kf1);
  return {
    sunColor: lower.sunColor.lerp(upper.sunColor, smoothT),
    sunAmbient: lower.sunAmbient.lerp(upper.sunAmbient, smoothT),
    coronaColor: lower.coronaColor.lerp(upper.coronaColor, smoothT),
    flareColor: lower.flareColor.lerp(upper.flareColor, smoothT),
    skyZenith: lower.skyZenith.lerp(upper.skyZenith, smoothT),
    skyHorizon: lower.skyHorizon.lerp(upper.skyHorizon, smoothT),
    skyHaze: lower.skyHaze.lerp(upper.skyHaze, smoothT),
  };
}

function computeSunDirectionFromAngles(elevation: number, azimuth: number): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - elevation);
  const theta = THREE.MathUtils.degToRad(azimuth);

  const sun = new THREE.Vector3();
  sun.setFromSphericalCoords(1, phi, theta);
  return sun.normalize();
}

const initialAngles = parseDaytime(DEFAULT_DAYTIME);
const initialColors = computeSolarColors(initialAngles.elevation);

const sharedSunDirection = computeSunDirectionFromAngles(
  initialAngles.elevation,
  initialAngles.azimuth,
);
const sharedSunColor = initialColors.sunColor;
const sharedSunAmbient = initialColors.sunAmbient;
const sharedCoronaColor = initialColors.coronaColor;
const sharedFlareColor = initialColors.flareColor;
const sharedSkyZenith = initialColors.skyZenith;
const sharedSkyHorizon = initialColors.skyHorizon;
const sharedSkyHaze = initialColors.skyHaze;

export const SolarUniforms = {
  sunDirection: { value: sharedSunDirection },
  uSunDirection: { value: sharedSunDirection },
  sunPosition: { value: sharedSunDirection },
  sunColor: { value: sharedSunColor },
  sunAmbient: { value: sharedSunAmbient },
  weatherOvercast: { value: 0 },
  weatherTerrainDim: { value: 0 },
  terrainLightFloor: { value: new THREE.Vector3() },
  coronaColor: { value: sharedCoronaColor },
  flareColor: { value: sharedFlareColor },
  skyZenith: { value: sharedSkyZenith },
  skyHorizon: { value: sharedSkyHorizon },
  skyHaze: { value: sharedSkyHaze },
};

function applySolarPosition(
  direction: THREE.Vector3,
  elevation: number,
  keyframes?: readonly SolarColorKeyframe[],
): THREE.Vector3 {
  const colors = computeSolarColors(elevation, keyframes);

  sharedSunDirection.copy(direction);
  sharedSunColor.copy(colors.sunColor);
  sharedSunAmbient.copy(colors.sunAmbient);
  sharedCoronaColor.copy(colors.coronaColor);
  sharedFlareColor.copy(colors.flareColor);
  sharedSkyZenith.copy(colors.skyZenith);
  sharedSkyHorizon.copy(colors.skyHorizon);
  sharedSkyHaze.copy(colors.skyHaze);

  return sharedSunDirection;
}

export function setSolarDaytime(timeStr: string): THREE.Vector3 {
  const { elevation, azimuth } = parseDaytime(timeStr);
  SolarUniforms.terrainLightFloor.value.set(0, 0, 0);
  return applySolarPosition(computeSunDirectionFromAngles(elevation, azimuth), elevation);
}

export function setSolarPreviewElevation(
  elevation: number,
  keyframes?: readonly SolarColorKeyframe[],
): THREE.Vector3 {
  if (!Number.isFinite(elevation) || elevation < -90 || elevation > 90) {
    throw new Error('Solar elevation must be between -90 and 90 degrees.');
  }
  SolarUniforms.terrainLightFloor.value.set(0.35, 0.35, 0.38);
  return applySolarPosition(computeSunDirectionFromAngles(elevation, 135), elevation, keyframes);
}

export function setSolarDateTime(date: Date, location: LatLng): THREE.Vector3 {
  if (
    !Number.isFinite(date.getTime()) ||
    !Number.isFinite(location.lat) || Math.abs(location.lat) > 90 ||
    !Number.isFinite(location.lng) || Math.abs(location.lng) > 180
  ) {
    throw new Error('Photo sunlight requires a valid capture date/time and GPS location.');
  }
  const { altitude, azimuth } = getPosition(date, location.lat, location.lng);
  if (!Number.isFinite(altitude) || !Number.isFinite(azimuth)) {
    throw new Error('Could not calculate the photo sun position.');
  }
  // SunCalc 2 uses degrees clockwise from north; north is -Z in this scene.
  const elevation = THREE.MathUtils.degToRad(altitude);
  const bearing = THREE.MathUtils.degToRad(azimuth);
  const direction = new THREE.Vector3(
    Math.cos(elevation) * Math.sin(bearing),
    Math.sin(elevation),
    -Math.cos(elevation) * Math.cos(bearing),
  ).normalize();
  SolarUniforms.terrainLightFloor.value.set(0.35, 0.35, 0.38);
  return applySolarPosition(direction, altitude);
}

export function getSolarDirection(): THREE.Vector3 {
  return sharedSunDirection;
}

export { SolarMesh, type SolarMeshOptions } from './Sky.js';
