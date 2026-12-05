const path = require("node:path");
const { randomBytes } = require("node:crypto");

require("dotenv").config({
  path: path.join(__dirname, ".env"),
});

const express = require("express");
const session = require("express-session");

const disponibilidadRoutes = require("./routes/disponibilidadRoutes");
const nivelesRoutes = require("./routes/nivelesRoutes");
const qrRoutes = require("./routes/qrRoutes");
const authRoutes = require("./routes/authRoutes");
const cajonesRoutes = require("./routes/cajonesRoutes");

const { cargarUsuario } = require("./controllers/authController");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const frontend = path.join(__dirname, "../Frontend");

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT debe ser un número entre 1 y 65535.");
}

app.disable("x-powered-by");

app.use(express.json({ limit: "16kb" }));

app.use(
  session({
    name: "esty.sid",
    secret: process.env.SESSION_SECRET || randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      maxAge: 30 * 60 * 1000,
      path: "/",
    },
  }),
);

app.use("/api/disponibilidad", disponibilidadRoutes);
app.use("/api/niveles", nivelesRoutes);
app.use("/api/enlace", qrRoutes);
app.use("/api/auth", authRoutes);

app.get("/api/admin/perfil", async (req, res) => {
  res.set("Cache-Control", "no-store");

  const usuario = await cargarUsuario(req);

  if (!usuario) {
    return res.status(401).json({
      error: "Debes iniciar sesión para continuar.",
    });
  }

  res.json({ usuario });
});

app.use("/api/admin", cajonesRoutes);

app.get(["/login", "/login.html"], (req, res) => {
  res.set("Cache-Control", "no-store");

  res.sendFile(path.join(frontend, "login.html"));
});

app.get(["/admin", "/admin.html"], async (req, res) => {
  res.set("Cache-Control", "no-store");

  const usuario = await cargarUsuario(req);

  if (!usuario) {
    return res.redirect("/login");
  }

  res.sendFile(path.join(__dirname, "views", "admin.html"));
});

app.use("/api", (req, res) => {
  res.status(404).json({
    error: "Ruta no encontrada.",
  });
});

app.use(
  express.static(frontend, {
    dotfiles: "deny",
  }),
);

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      error: "El formato de los datos no es válido.",
    });
  }

  if (error.type === "entity.too.large") {
    return res.status(413).json({
      error: "Los datos enviados son demasiado grandes.",
    });
  }

  if (error.status === 404) {
    return res.status(404).send("Página no encontrada.");
  }

  console.error("Error del servidor:", error.code || error.name);

  return res.status(500).json({
    error: "No fue posible completar la solicitud.",
  });
});

const servidor = app.listen(PORT, "0.0.0.0");

servidor.on("listening", () => {
  console.log("Estaciona YA funcionando en http://localhost:" + PORT);
});

servidor.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(
      "El puerto " +
        PORT +
        " está ocupado. Detén el servidor anterior con Ctrl + C " +
        "y vuelve a ejecutar node server.js.",
    );
  } else {
    console.error(
      "No se pudo iniciar el servidor:",
      error.code || error.message,
    );
  }

  process.exitCode = 1;
});
