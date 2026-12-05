require("dotenv").config();

const express = require("express");
const mysql = require("mysql2/promise");
const os = require("os");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

const db = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "estaciona_ya",
  port: Number(process.env.DB_PORT || 3306),
});

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/disponibilidad", async (req, res) => {
  try {
    const [niveles] = await db.query(`
            SELECT
                n.id_nivel,
                n.nombre,
                COUNT(c.id_cajon) AS capacidad,
                SUM(
                    CASE
                        WHEN c.estado = 'disponible'
                        AND c.habilitado = 1
                        THEN 1 ELSE 0
                    END
                ) AS disponibles,
                SUM(
                    CASE
                        WHEN c.id_cajon IS NOT NULL
                        AND NOT (
                            c.estado = 'disponible'
                            AND c.habilitado = 1
                        )
                        THEN 1 ELSE 0
                    END
                ) AS ocupados
            FROM niveles n
            LEFT JOIN cajones c ON n.id_nivel = c.id_nivel
            GROUP BY n.id_nivel, n.nombre, n.orden
            ORDER BY n.orden
        `);

    const capacidadTotal = niveles.reduce(
      (total, nivel) => total + Number(nivel.capacidad),
      0,
    );

    const disponiblesTotal = niveles.reduce(
      (total, nivel) => total + Number(nivel.disponibles),
      0,
    );

    const ocupadosTotal = capacidadTotal - disponiblesTotal;

    res.json({
      capacidad_total: capacidadTotal,
      disponibles: disponiblesTotal,
      ocupados: ocupadosTotal,
      porcentaje_ocupacion: capacidadTotal
        ? Math.round((ocupadosTotal / capacidadTotal) * 100)
        : 0,
      niveles,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Error al consultar disponibilidad",
    });
  }
});

app.get("/api/niveles/:id/cajones", async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        error: "Nivel inválido",
      });
    }

    const [niveles] = await db.execute(
      "SELECT id_nivel, nombre FROM niveles WHERE id_nivel = ?",
      [id],
    );

    if (niveles.length === 0) {
      return res.status(404).json({
        error: "Nivel no encontrado",
      });
    }

    const [cajones] = await db.execute(
      `
            SELECT
                identificador,
                CASE
                    WHEN estado = 'disponible' AND habilitado = 1
                    THEN 'disponible'
                    ELSE 'ocupado'
                END AS estado
            FROM cajones
            WHERE id_nivel = ?
            ORDER BY identificador
        `,
      [id],
    );

    res.json({
      nivel: niveles[0],
      cajones,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Error al consultar cajones",
    });
  }
});

function obtenerIP() {
  const interfaces = os.networkInterfaces();

  for (const lista of Object.values(interfaces)) {
    for (const interfaz of lista || []) {
      if (interfaz.family === "IPv4" && !interfaz.internal) {
        return interfaz.address;
      }
    }
  }

  return "localhost";
}

app.get("/api/enlace", (req, res) => {
  const url = process.env.PUBLIC_URL || `http://${obtenerIP()}:${PORT}`;

  res.json({ url });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Estaciona YA funcionando en puerto ${PORT}`);
});
