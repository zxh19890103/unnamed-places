export const SCENE_WEATHER_CONFIG = {
  skyRadius: 60_000,
  cloudFogScale: 0.1,
  haze: {
    clear: { density: 0.0001, skyStrength: 0.25 },
    overcast: { density: 0.00015, skyStrength: 0.5 },
    fog: { density: 0.0003, skyStrength: 0.8 },
  },
  // coveragePercent is the API input; coverage is the desired sky-dome percentage.
  cloudyAppearance: [
    { coveragePercent: 0, coverage: 0, cloudGrey: 0, terrainDim: 0 },
    { coveragePercent: 10, coverage: 10, cloudGrey: 0.04, terrainDim: 0.02 },
    { coveragePercent: 30, coverage: 30, cloudGrey: 0.10, terrainDim: 0.06 },
    { coveragePercent: 50, coverage: 50, cloudGrey: 0.18, terrainDim: 0.10 },
    { coveragePercent: 70, coverage: 70, cloudGrey: 0.26, terrainDim: 0.15 },
    { coveragePercent: 85, coverage: 85, cloudGrey: 0.34, terrainDim: 0.20 },
    { coveragePercent: 100, coverage: 100, cloudGrey: 0.42, terrainDim: 0.25 },
  ],
} as const;
