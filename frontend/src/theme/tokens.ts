export const colors = {
  surface: "#0B0E14",
  onSurface: "#FFFFFF",
  surfaceSecondary: "#151A22",
  onSurfaceSecondary: "#A1ABB9",
  surfaceTertiary: "#1E2430",
  onSurfaceTertiary: "#818C9C",
  brand: "#F7931A",
  brandPrimary: "#FFB020",
  onBrandPrimary: "#0B0E14",
  brandSecondary: "#D98311",
  brandTertiary: "#3D2708",
  success: "#00E676",
  warning: "#FFC400",
  error: "#FF3B30",
  border: "#2A3241",
  borderStrong: "#3A4556",
  divider: "#1E2430",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 4,
  md: 8,
  lg: 12,
  pill: 999,
} as const;

export const fonts = {
  // Use uppercase + letter-spacing on system bold to mimic "Rajdhani" technical feel
  display: undefined as string | undefined,
  text: undefined as string | undefined,
};
