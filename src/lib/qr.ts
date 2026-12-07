import "server-only";
import QRCode from "qrcode";

/** Medium error correction survives a little print damage / a logo overlay. */
const OPTIONS = { errorCorrectionLevel: "M" as const, margin: 1 };

export function qrSvg(data: string, color = "#0a0a0a") {
  return QRCode.toString(data, { ...OPTIONS, type: "svg", color: { dark: color, light: "#ffffff" } });
}

export function qrPng(data: string, width = 1024, color = "#0a0a0a") {
  return QRCode.toBuffer(data, { ...OPTIONS, type: "png", width, color: { dark: color, light: "#ffffff" } });
}
