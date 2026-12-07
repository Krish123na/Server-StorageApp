export function getCookieOptions() {
  const isProd =
    process.env.NODE_ENV === "production" ||
    Boolean(process.env.RENDER) ||
    (process.env.CLIENT_URL && process.env.CLIENT_URL.startsWith("https://"));

  return {
    httpOnly: true,
    signed: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
  };
}

export function getClearCookieOptions() {
  const isProd =
    process.env.NODE_ENV === "production" ||
    Boolean(process.env.RENDER) ||
    (process.env.CLIENT_URL && process.env.CLIENT_URL.startsWith("https://"));

  return {
    httpOnly: true,
    signed: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
  };
}
