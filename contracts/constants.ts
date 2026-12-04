export const Session = {
  cookieName: "__session",
  maxAgeSeconds: 15 * 24 * 60 * 60,
} as const;

export const ErrorMessages = {
  unauthenticated: "Authentication required",
  insufficientRole: "Insufficient permissions",
} as const;

export const Paths = {
  login: "/login",
} as const;
