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
    await img(await QRCode.toDataURL(v, { width: 800, margin: 2 }), x, y, size);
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
  return { line, img, qr, save };
}
export async function ticket({ event: e, order: o }: Pass, t: Ticket) {
  const { line, qr, img, save } = await page(false, e.settings.accent);
  line(e.organization || "TrackTheEvent", 155, 43, 800, e.settings.accent);
  await img(e.settings.logo, 700, 265, 300, 120);
  line(e.title, 420, 80, 830);
  line(when(e.starts, e.settings.zone) + " · " + e.settings.zone, 520, 44);
  line(e.settings.venue, 600);
  line(t.name, 790, 74, 780);
  line(
    e.settings.types.find((x) => x.key === o.type)!.title +
      " · " +
      (t.seat || "Unassigned seating"),
    880,
  );
  await qr(t.qr!, 700, 1250, 595);
  line("TICKET  /  " + t.id, 1660, 36);
  line("Show at entry, checkpoints and exit", 1770, 42, 680, e.settings.accent);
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
