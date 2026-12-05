const QRCode = require("qrcode");

const ENLACE_WEB = process.env.APP_URL?.trim() || "http://192.168.1.78:3000";

function obtenerEnlace(req, res) {
  res.set("Cache-Control", "no-store");

  return res.json({
    enlace: ENLACE_WEB,
    qr: "/api/enlace/qr",
  });
}

async function generarQR(req, res) {
  try {
    const imagen = await QRCode.toBuffer(ENLACE_WEB, {
      type: "png",
      width: 400,
      margin: 4,
      errorCorrectionLevel: "M",
    });

    res.type("png");
    res.set("Cache-Control", "no-store");
    res.set("Content-Disposition", 'inline; filename="estaciona-ya-qr.png"');

    return res.send(imagen);
  } catch (error) {
    console.error("Error al generar el QR:", error);

    return res.status(500).json({
      mensaje: "No se pudo generar el código QR.",
    });
  }
}

module.exports = { obtenerEnlace, generarQR };
