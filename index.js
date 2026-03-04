// index.js (Gmail OAuth + listar emails + Swagger UI)
const express = require("express");
const { google } = require("googleapis");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const swaggerUi = require("swagger-ui-express");
const swaggerJSDoc = require("swagger-jsdoc");

const app = express();
app.use(express.json({ limit: "5mb" }));

const PORT = Number(process.env.PORT || 3000);

const {
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI,
} = process.env;

if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
  console.error("Faltan variables Gmail OAuth en .env (GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI).");
  process.exit(1);
}

const TOKENS_PATH = path.join(__dirname, "tokens.json");

const oauth2Client = new google.auth.OAuth2(
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI
);

// -------------------- Tokens helpers --------------------

function loadTokensIfExist() {
  try {
    if (fs.existsSync(TOKENS_PATH)) {
      const tokens = JSON.parse(fs.readFileSync(TOKENS_PATH, "utf8"));
      oauth2Client.setCredentials(tokens);
      return tokens;
    }
  } catch (e) {
    console.error("Error leyendo tokens.json:", e);
  }
  return null;
}

function saveTokens(tokens) {
  fs.writeFileSync(TOKENS_PATH, JSON.stringify(tokens, null, 2), "utf8");
}

function clearTokens() {
  if (fs.existsSync(TOKENS_PATH)) fs.unlinkSync(TOKENS_PATH);
  oauth2Client.setCredentials({});
}

function ensureAuthed(req, res, next) {
  const tokens = oauth2Client.credentials;
  const ok = tokens && (tokens.access_token || tokens.refresh_token);
  if (!ok) {
    return res.status(401).json({
      ok: false,
      message: "No autenticado. Abrí /auth/url, autorizá y luego volvé a intentar.",
    });
  }
  next();
}

// Cargar tokens al arrancar si existen
loadTokensIfExist();

// -------------------- Gmail helpers --------------------

function getHeader(headers, name) {
  const h = (headers || []).find(
    (x) => (x.name || "").toLowerCase() === name.toLowerCase()
  );
  return h?.value || "";
}

async function getMessageMetadata(gmail, id) {
  // metadata es más liviano que full
  const msg = await gmail.users.messages.get({
    userId: "me",
    id,
    format: "metadata",
    metadataHeaders: ["From", "To", "Subject", "Date"],
  });

  const headers = msg.data.payload?.headers || [];

  return {
    id: msg.data.id,
    threadId: msg.data.threadId,
    labelIds: msg.data.labelIds || [],
    snippet: msg.data.snippet || "",
    from: getHeader(headers, "From"),
    to: getHeader(headers, "To"),
    subject: getHeader(headers, "Subject"),
    date: getHeader(headers, "Date"),
  };
}

// -------------------- Swagger --------------------

const swaggerSpec = swaggerJSDoc({
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Gmail Emails API",
      version: "1.0.0",
      description:
        "API para autenticar Gmail OAuth y listar emails (readonly). Guarda tokens en tokens.json localmente.",
    },
    servers: [{ url: `http://localhost:${PORT}` }],
    tags: [
      { name: "Health", description: "Estado de la API" },
      { name: "Auth", description: "OAuth con Google/Gmail" },
      { name: "Emails", description: "Listado de emails (readonly)" },
    ],
  },
  apis: [__filename], // lee los JSDoc @openapi de este archivo
});

app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get("/docs.json", (req, res) => res.json(swaggerSpec));

// -------------------- Routes --------------------

/**
 * @openapi
 * /:
 *   get:
 *     tags: [Health]
 *     summary: Health check
 *     responses:
 *       200:
 *         description: API OK
 */
app.get("/", (req, res) => {
  res.json({
    ok: true,
    message: "Gmail API OK (solo lectura + listado de emails)",
    auth: { url: "/auth/url", callback: "/auth/callback" },
    emails: { list: "/emails (max fijo: 3 por hoja)" },
    docs: { ui: "/docs", json: "/docs.json" },
  });
});

/**
 * @openapi
 * /auth/url:
 *   get:
 *     tags: [Auth]
 *     summary: Genera la URL para autorizar Gmail OAuth
 *     description: Abrí la URL devuelta en el navegador y aceptá permisos. Google redirige a /auth/callback.
 *     responses:
 *       200:
 *         description: Devuelve la URL de autorización
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 ok:
 *                   type: boolean
 *                 url:
 *                   type: string
 */
app.get("/auth/url", (req, res) => {
  const scopes = ["https://www.googleapis.com/auth/gmail.readonly"];
  const url = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: scopes,
  });
  res.json({ ok: true, url });
});

/**
 * @openapi
 * /auth/callback:
 *   get:
 *     tags: [Auth]
 *     summary: Callback OAuth (Google redirige aquí con ?code=)
 *     parameters:
 *       - in: query
 *         name: code
 *         required: true
 *         schema:
 *           type: string
 *         description: Código OAuth provisto por Google
 *     responses:
 *       200:
 *         description: Tokens guardados en tokens.json
 *       400:
 *         description: Falta el parámetro code
 *       500:
 *         description: Error en callback OAuth
 */
app.get("/auth/callback", async (req, res) => {
  try {
    const code = String(req.query.code || "").trim();
    if (!code) return res.status(400).json({ ok: false, message: "Falta ?code=" });

    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);
    saveTokens(tokens);

    res.json({
      ok: true,
      message: "Autenticación OK. Tokens guardados en tokens.json",
      tokens_saved: {
        has_access_token: Boolean(tokens.access_token),
        has_refresh_token: Boolean(tokens.refresh_token),
        expiry_date: tokens.expiry_date || null,
      },
      next: "Probá GET /emails",
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      ok: false,
      message: "Error en callback OAuth",
      error: String(err),
    });
  }
});

/**
 * @openapi
 * /logout:
 *   post:
 *     tags: [Auth]
 *     summary: Borra tokens locales (tokens.json) y desloguea
 *     responses:
 *       200:
 *         description: Tokens borrados
 *       500:
 *         description: No se pudo borrar tokens
 */
app.post("/logout", (req, res) => {
  try {
    clearTokens();
    res.json({ ok: true, message: "Tokens borrados (tokens.json eliminado)." });
  } catch (err) {
    res.status(500).json({ ok: false, message: "No se pudo borrar tokens", error: String(err) });
  }
});

/**
 * @openapi
 * /emails:
 *   get:
 *     tags: [Emails]
 *     summary: Lista emails (max fijo 3 por página)
 *     description: Usa Gmail search query (q) y pageToken para paginar. Requiere OAuth previo.
 *     parameters:
 *       - in: query
 *         name: q
 *         required: false
 *         schema:
 *           type: string
 *         description: Query de Gmail (ej. in:inbox, from:x, subject:factura newer_than:7d)
 *       - in: query
 *         name: pageToken
 *         required: false
 *         schema:
 *           type: string
 *         description: Token de paginado provisto por Gmail (nextPageToken)
 *     responses:
 *       200:
 *         description: Lista de emails con metadata
 *       401:
 *         description: No autenticado
 *       500:
 *         description: Error leyendo emails
 */
app.get("/emails", ensureAuthed, async (req, res) => {
  try {
    const gmail = google.gmail({ version: "v1", auth: oauth2Client });

    const q =
      typeof req.query.q === "string" && req.query.q.trim()
        ? req.query.q.trim()
        : "in:inbox";
    const pageToken =
      typeof req.query.pageToken === "string" ? req.query.pageToken : undefined;

    const maxResults = 3; // fijo

    const listResp = await gmail.users.messages.list({
      userId: "me",
      q,
      maxResults,
      pageToken,
    });

    const messages = listResp.data.messages || [];
    const nextPageToken = listResp.data.nextPageToken || null;

    const emails = [];
    for (const m of messages) {
      emails.push(await getMessageMetadata(gmail, m.id));
    }

    res.json({
      ok: true,
      query: { q, maxResults },
      page: { nextPageToken, count: emails.length },
      emails,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, message: "Error leyendo emails", error: String(err) });
  }
});

// -------------------- Start --------------------

app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
  console.log(`Auth URL: http://localhost:${PORT}/auth/url`);
  console.log(`Swagger UI: http://localhost:${PORT}/docs`);
});