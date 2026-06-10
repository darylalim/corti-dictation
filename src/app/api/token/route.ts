import { CortiAuth } from "@corti/sdk";
import { NextResponse } from "next/server";

/**
 * Mints a short-lived browser token scoped to the transcribe WebSocket only.
 * The client secret never leaves the server; even an intercepted token cannot
 * read or modify any other data.
 */
export async function POST() {
  const tenantName = process.env.CORTI_TENANT_NAME;
  const clientId = process.env.CORTI_CLIENT_ID;
  const clientSecret = process.env.CORTI_CLIENT_SECRET;
  const environment = process.env.CORTI_ENVIRONMENT;

  if (
    !tenantName ||
    !clientId ||
    !clientSecret ||
    !environment ||
    tenantName.startsWith("your_") ||
    clientId.startsWith("your_") ||
    clientSecret.startsWith("your_")
  ) {
    return NextResponse.json(
      {
        error:
          "Corti credentials are not configured. Copy them from https://console.corti.app into .env (see .env.example).",
      },
      { status: 500 },
    );
  }

  try {
    const auth = new CortiAuth({ environment, tenantName });
    const token = await auth.getToken({
      clientId,
      clientSecret,
      scopes: ["transcribe"],
    });

    return NextResponse.json({
      accessToken: token.accessToken,
      expiresIn: token.expiresIn,
    });
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Token request to Corti failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
