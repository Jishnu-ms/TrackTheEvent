import { PDFDocument } from "pdf-lib";
import QRCode from "qrcode";
import type { Pass, Ticket, Cert } from "./model";
import { when, short } from "./model";
import { saveFile } from "./api";
async function page(landscape = false, accent = "#3935c4") {
  await document.fonts.ready;
  const c = document.createElement("canvas"),
    w = (c.width = landscape ? 2100 : 1400),
    h = (c.height = landscape ? 1400 : 1950);
  const g = c.getContext("2d")!;
  g.fillStyle = "white";
  g.fillRect(0, 0, w, h);
  g.strokeStyle = accent;
  g.lineWidth = 9;
  g.strokeRect(42, 42, w - 84, h - 84);
  g.lineWidth = 2;
  g.strokeRect(61, 61, w - 122, h - 122);
  const line = (
    text: string,
    y: number,
    size = 48,
    weight = 640,
    colour = "#18192e",
    x = w / 2,
    max = w - 230,
  ) => {
    g.fillStyle = colour;
    g.textAlign = "center";
    g.font = weight + " " + size + 'px "Manrope Variable", sans-serif';
    g.fillText(text || "", x, y, max);
  };
  async function img(
    url: string,
    x: number,
    y: number,
    size: number,
    height = size,
  ) {
    if (
      !url ||
      !(
        url.startsWith("data:image/png;") ||
        url.startsWith(
          import.meta.env.VITE_SUPABASE_URL +
            "/storage/v1/object/public/tte-brand/",
        )
      )
    )
      return;
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.src = url;
    try {
      await i.decode();
      const ratio = Math.min(size / i.width, height / i.height);
      g.drawImage(
        i,
        x - (i.width * ratio) / 2,
        y - (i.height * ratio) / 2,
        i.width * ratio,
        i.height * ratio,
      );
    } catch {
      /* Preserve text and QR when a brand image cannot be loaded. */
    }
  }
  async function qr(v: string, x: number, y: number, size: number) {
    await img(await QRCode.toDataURL(v, { width: 800, margin: 4 }), x, y, size);
  }
  async function save(name: string) {
    const doc = await PDFDocument.create(),
      p = doc.addPage([w / 2.5, h / 2.5]);
    p.drawImage(await doc.embedPng(c.toDataURL()), {
      x: 0,
      y: 0,
      width: p.getWidth(),
      height: p.getHeight(),
    });
    saveFile(
      name + ".pdf",
      new Blob([new Uint8Array(await doc.save())], { type: "application/pdf" }),
    );
  }
  return { line, img, qr, save, g };
}
export async function ticket({ event: e, order: o }: Pass, t: Ticket) {
  if (e.settings.dynamic || !t.qr)
    throw Error("Open your live QR code for this ticket.");
  const { line, qr, img, save, g } = await page();
  const s = e.settings,
    ink = "#1e1838";
  const block = (
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    c: string,
  ) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fillStyle = c;
    g.fill();
  };
  block(0, 0, 1400, 1950, 0, "#efedff");
  block(66, 62, 1268, 1826, 62, "white");
  g.save();
  g.clip();
  const bg = g.createLinearGradient(105, 70, 1300, 500);
  bg.addColorStop(0, "#2c216d");
  bg.addColorStop(0.7, "#583aed");
  bg.addColorStop(1, s.accent);
  g.fillStyle = bg;
  g.fillRect(65, 60, 1270, 570);
  g.fillStyle = "#1a104744";
  g.fillRect(65, 60, 1270, 570);
  g.save();
  g.translate(1185, 205);
  for (let i = 0; i < 10; i++) {
    g.rotate(Math.PI / 5);
    block(-13, -109, 26, 109, 0, "#deff76");
  }
  g.restore();
  const wave = (y: number, color: string, width: number) => {
    g.beginPath();
    g.moveTo(0, y + 145);
    g.bezierCurveTo(600, y - 204, 790, y + 347, 1410, y - 40);
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  };
  wave(463, "#ff734d", 122);
  wave(538, "#ffaac8", 106);
  wave(610, "#a2f6db", 95);
  for (let i = 0; i < 12; i++) wave(475 + i * 11, "#2b1853", 3);
  g.fillStyle = "#fff";
  g.fillRect(66, 636, 1268, 1040);
  block(58, 1780, 1285, 130, 0, ink);
  g.restore();
  const left = (
    text: string,
    x: number,
    y: number,
    size: number,
    max: number,
    color = ink,
    weight = 790,
  ) => {
    g.font = weight + " " + size + 'px "Manrope Variable", sans-serif';
    g.fillStyle = color;
    g.textAlign = "left";
    g.fillText(text, x, y, max);
  };
  // Fit even lengthy event titles and names into two lines without clipping.
  function fit(
    text: string,
    y: number,
    size: number,
    width: number,
    color = ink,
  ) {
    g.font = "800 " + size + 'px "Manrope Variable", sans-serif';
    if (g.measureText(text).width <= width)
      return left(text, 140, y, size, width, color);
    const middle = Math.floor(text.length / 2);
    const spaces = Array.from(text.matchAll(/ +/g), (m) => m.index!).sort(
      (a, b) => Math.abs(a - middle) - Math.abs(b - middle),
    );
    const cut =
      spaces.length && Math.abs(spaces[0] - middle) < middle / 2
        ? spaces[0]
        : middle;
    left(text.slice(0, cut), 140, y - size * 0.45, size * 0.8, width, color);
    left(
      text.slice(cut).trim(),
      140,
      y + size * 0.45,
      size * 0.8,
      width,
      color,
    );
  }
  if (s.logo) {
    block(137, 108, 92, 92, 18, "white");
    await img(s.logo, 183, 154, 78, 78);
  }
  left(
    e.organization || "TrackTheEvent",
    s.logo ? 254 : 140,
    167,
    40,
    770,
    "#fff",
  );
  fit(e.title, 337, 91, 922, "#fff");
  const label = (v: string, x: number, y: number) =>
    left(v, x, y, 28, 690, "#675ca0");
  label("ATTENDEE", 140, 737);
  label(t.seat ? "SEAT" : "ADMIT", 1020, 737);
  fit(t.name, 839, 72, 795);
  left(t.seat || "01", 1020, 839, 78, 230);
  left(
    s.types.find((x) => x.key === o.type)?.title || "Entry pass",
    140,
    942,
    44,
    1100,
    "#5a3af1",
  );
  block(140, 985, 1120, 3, 0, "#e6e2f4");
  left(when(e.starts, s.zone) + " · " + s.zone, 140, 1061, 44, 1100);
  left(s.venue, 140, 1124, 41, 1100, "#524969", 620);
  for (let i = 112; i < 1285; i += 32) block(i, 1197, 18, 4, 0, "#cbc6df");
  for (const x of [66, 1334]) block(x - 35, 1164, 70, 70, 35, "#efedff");
  await qr(t.qr, 400, 1484, 510);
  label("ENTRY PASS", 740, 1354);
  left("Show at the gate", 740, 1440, 57, 510);
  left("Scan at entry, sessions", 740, 1514, 37, 507, "#504873", 620);
  left("and checkout.", 740, 1567, 37, 507, "#504873", 620);
  left(short(t.id), 740, 1674, 45, 510);
  line("TrackTheEvent    /    " + t.id, 1847, 34, 720, "#fff");
  await save("ticket-" + short(t.id));
}
export async function certificate(c: Cert) {
  const s = c.snapshot,
    { line, img, qr, save } = await page(true, s.accent);
  await img(s.logo, 1050, 165, 380, 130);
  line(s.org, 305, 52, 760, s.accent);
  line(s.heading, 475, 96, 830);
  line(s.name, 680, 104, 840, s.accent);
  line(s.wording, 805, 46);
  line(s.title, 905, 70, 810);
  line(when(s.date, s.zone), 990, 40);
  await img(s.signature, 420, 1100, 360, 100);
  line(s.signer, 1215, 45, 720, "#18192e", 420, 590);
  line("Authorized signatory", 1275, 33, 590, s.accent, 420);
  line("Certificate ID", 1195, 29, 630, s.accent);
  line(c.id, 1255, 30);
  await qr(location.origin + "/verify/" + c.id, 1750, 1155, 248);
  line("Scan to verify", 1310, 27, 650, s.accent, 1750);
  await save("certificate-" + short(c.id));
}
export async function receipt(d: Pass) {
  const { line, save } = await page();
  line("SIMULATION · NO FUNDS TRANSFERRED", 240, 48, 840, "#3935c4");
  line("Booking receipt", 430, 84, 850);
  line(d.event.title, 630, 64);
  line("Order " + d.order.id, 770, 39);
  line(when(d.order.created), 860);
  line(
    d.tickets.length +
      " × " +
      d.event.settings.types.find((t) => t.key === d.order.type)?.title,
    1050,
  );
  line("INR " + d.order.amount, 1250, 90, 850);
  line("Payment method · " + d.payments[0]?.method, 1440);
  line("For testing only · No tax invoice issued", 1640, 39);
  await save("receipt-" + short(d.order.id));
}
