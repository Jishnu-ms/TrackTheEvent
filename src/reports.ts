import { strToU8, zipSync } from "fflate";
import { saveFile } from "./api";
import type { EventData, Ticket } from "./model";
export function report(e: EventData, tickets: Ticket[], excel: boolean) {
  const rows = [
    [
      "Name",
      "Email",
      "Ticket",
      "Status",
      "Team",
      "Seat",
      "Attendance %",
      "Eligible",
      "Certificate",
      "Order ID",
      "Booking total INR",
      "Source",
      "Created",
      "Feedback",
    ],
    ...tickets.map((t) => [
      t.name,
      t.email,
      e.settings.types.find((x) => x.key === t.order.type)?.title,
      t.order.state,
      t.order.team,
      t.seat,
      t.progress.percent,
      t.progress.eligible,
      t.certificate?.revoked ? "revoked" : t.certificate?.id,
      t.order.id,
      t.order.amount,
      t.order.source,
      t.order.created,
      t.feedback?.message,
    ]),
  ];
  const safe = (v: unknown) =>
    String(v ?? "").replace(/^[\s]*[=+@-]/, (x) => "'" + x);
  if (!excel) {
    saveFile(
      e.slug + ".csv",
      new Blob(
        [
          "\ufeff" +
            rows
              .map((r) =>
                r
                  .map((v) => '"' + safe(v).replaceAll('"', '""') + '"')
                  .join(","),
              )
              .join("\r\n"),
        ],
        { type: "text/csv" },
      ),
    );
    return;
  }
  const xml = (s: string) =>
      strToU8('<?xml version="1.0" encoding="UTF-8"?>' + s),
    ns = "http://schemas.openxmlformats.org/",
    sheet = ns + "spreadsheetml/2006/main",
    doc = ns + "officeDocument/2006/relationships";
  const rel = (type: string, target: string) =>
    xml(
      '<Relationships xmlns="' +
        ns +
        'package/2006/relationships"><Relationship Id="rId1" Type="' +
        doc +
        "/" +
        type +
        '" Target="' +
        target +
        '"/></Relationships>',
    );
  const data = zipSync({
    "[Content_Types].xml": xml(
      '<Types xmlns="' +
        ns +
        'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/data.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
    "_rels/.rels": rel("officeDocument", "xl/workbook.xml"),
    "xl/workbook.xml": xml(
      '<workbook xmlns="' +
        sheet +
        '" xmlns:r="' +
        doc +
        '"><sheets><sheet name="Attendance" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    "xl/_rels/workbook.xml.rels": rel("worksheet", "worksheets/data.xml"),
    "xl/worksheets/data.xml": xml(
      '<worksheet xmlns="' +
        sheet +
        '"><sheetData>' +
        rows
          .map(
            (row) =>
              "<row>" +
              row
                .map(
                  (v) =>
                    '<c t="inlineStr"><is><t>' +
                    safe(v)
                      .replaceAll("&", "&amp;")
                      .replaceAll("<", "&lt;")
                      .replaceAll(">", "&gt;")
                      .replace(/[\x00-\x08\x0b-\x1f]/g, "") +
                    "</t></is></c>",
                )
                .join("") +
              "</row>",
          )
          .join("") +
        "</sheetData></worksheet>",
    ),
  });
  saveFile(
    e.slug + ".xlsx",
    new Blob([new Uint8Array(data)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
}
export async function parseDoc(file: File) {
  if (file.size > 2 * 1024 * 1024) throw Error("File must be under 2 MB");
  if (file.type === "text/plain") return file.text();
  if (file.type !== "application/pdf") throw Error("Choose PDF or plain text");
  const pdf = await import("pdfjs-dist"),
    worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdf.getDocument({ data: await file.arrayBuffer() }).promise;
  try {
    if (doc.numPages > 60) throw Error("Maximum 60 pages");
    let body = "";
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const text = await page.getTextContent();
      body += text.items.map((x) => ("str" in x ? x.str : "")).join(" ") + "\n";
      if (body.length > 120000) throw Error("Maximum 120,000 characters");
    }
    return body;
  } finally {
    await doc.destroy();
  }
}
