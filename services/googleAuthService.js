import { OAuth2Client } from "google-auth-library";

export async function verifyIdToken(idToken) {
  const clientId =
    process.env.GOOGLE_CLIENT_ID ||
    "1090867938230-5ou6j3v3qv3f1v3u5b5g4f3j6r4u2j8m.apps.googleusercontent.com";

  const client = new OAuth2Client(clientId);
  const loginTicket = await client.verifyIdToken({
    idToken,
    audience: clientId,
  });

  return loginTicket.getPayload();
}
