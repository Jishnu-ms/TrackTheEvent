import { test, expect, type Page } from "@playwright/test";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
if (process.env.PGHOST !== "127.0.0.1" || !process.env.PGPORT)
  throw Error("Use tests/local.sh");
const db = new pg.Pool(),
  owner = randomUUID(),
  email = owner + "@event.test";
const q = (sql: string, args: any[] = []) =>
  db.query(sql, args).then((r) => r.rows);
async function bridge(page: Page, signed = false) {
  page.on("pageerror", (err) => console.error("Page error", err.message));
  // Auth test double only. Each RPC executes against a fresh PostgreSQL cluster under the calling role.
  await page.route("**/*.supabase.co/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    const send = (data: unknown, status = 200) =>
      route.fulfill({
        json: data,
        status,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "*",
        },
      });
    if (req.method() === "OPTIONS") return send({});
    if (path === "/auth/v1/token" && signed)
      return send({
        access_token: "test-token",
        refresh_token: "sample",
        expires_in: 3600,
        token_type: "bearer",
        user: {
          id: owner,
          email,
          aud: "authenticated",
          role: "authenticated",
          user_metadata: {},
          app_metadata: {},
        },
      });
    if (!path.includes("/rest/v1/rpc/"))
      return send({ message: "Unsupported test route" }, 400);
    const { op, p } = req.postDataJSON(),
      fn = path.endsWith("knowledge") ? "knowledge" : "track";
    const c = await db.connect();
    try {
      const who =
        signed && req.headers().authorization === "Bearer test-token"
          ? owner
          : "";
      await c.query("begin");
      await c.query("select set_config('test.uid',$1,true)", [who]);
      await c.query("set local role " + (who ? "authenticated" : "anon"));
      const r = await c.query("select public." + fn + "($1,$2) as value", [
        op,
        p,
      ]);
      await c.query("commit");
      return send(r.rows[0].value);
    } catch (e: any) {
      await c.query("rollback");
      console.warn(op, e.message);
      return send({ code: e.code, message: e.message }, 400);
    } finally {
      c.release();
    }
  });
  await page.routeWebSocket("**/realtime/**", (ws) => {
    ws.onMessage(() => {});
  });
}
test.beforeAll(async () => {
  await q("insert into auth.users(id,email) values($1,$2)", [owner, email]);
});
test.afterAll(() => db.end());
test("responsive home with no event discovery", async ({ page }) => {
  await bridge(page);
  const queries: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/rpc/track") && r.method() === "POST")
      queries.push(r.postDataJSON().op);
  });
  await page.goto("/");
  await expect(page.getByText("Got an invitation?")).toBeVisible();
  await expect(page.locator('a[href*="/e/"],input[type=search]')).toHaveCount(
    0,
  );
  await page.evaluate(() => document.fonts.ready);
  expect(queries).not.toContain("discover");
  await page.screenshot({ path: "test-results/desktop.png", fullPage: true });
  await page.setViewportSize({ width: 375, height: 815 });
  await expect(page.getByText("Create event")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.screenshot({ path: "test-results/phone.png", fullPage: true });
});
test("organizer to guest, QR, mandatory checkpoint, checkout and public certificate", async ({
  page,
  browser,
}) => {
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await bridge(page, true);
  await page.goto("/work");
  await page.getByLabel("Email").fill(email);
  await page.screenshot({ path: "test-results/login.png" });
  await page.getByLabel("Password").fill("test-only");
  await click("Sign in");
  await click("Create workspace");
  await page.getByLabel("Organization name").fill("Design School");
  await click("Create");
  await page.getByRole("link", { name: "Create event" }).click();
  await page.getByLabel("Event title").fill("Listening Studio");
  await page
    .getByLabel("Description")
    .fill("Hands-on workshop in experimental sound design.");
  await page.getByLabel("Venue or meeting details").fill("Hall 1");
  const local = (n: number) =>
    new Date(Date.now() + n * 60000).toISOString().slice(0, 16);
  await page.getByLabel("Event starts").fill(local(-1));
  await page.getByLabel("Event ends").fill(local(10));
  await page.screenshot({ path: "test-results/editor.png", fullPage: true });
  await click("2. Schedule");
  await click("Add session");
  await click("3. Tickets");
  await page.getByLabel(/Price per person/).fill("150");
  await click("5. Seating");
  await click("Add row");
  await click("6. Attendance");
  await page.getByLabel("Authorized signatory").fill("Director");
  await click("7. Review");
  await click("Save draft");
  await click("Publish event");
  await expect(page.getByText("published", { exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/dashboard.png", fullPage: true });
  const e = (
    await q("select * from tte.events where title='Listening Studio'")
  )[0];
  await click("Share");
  const invitation = await page.getByLabel("Invitation link").inputValue();
  expect(invitation).toContain("/e/" + e.slug + "#invite=" + e.secret);
  await click("Close");
  const guest = await browser.newPage({
    viewport: { width: 393, height: 850 },
  });
  await bridge(guest);
  await guest.goto("http://127.0.0.1:4173/e/" + e.slug);
  await expect(
    guest.getByRole("heading", { name: "Invitation required" }),
  ).toBeVisible();
  await expect(guest.getByLabel("Full name")).toHaveCount(0);
  await guest.goto(invitation);
  await expect(guest.getByText("8 spots left")).toBeVisible();
  await guest.getByRole("button", { name: "Go to registration" }).click();
  await expect(guest.locator("#registration")).toBeFocused();
  await guest.getByLabel("Full name").fill("Sample Attendee");
  await guest.getByLabel("Email").fill("guest@event.test");
  await guest.getByLabel(/Show my name/).check();
  await guest.getByRole("button", { name: /^A1 / }).click();
  await guest.screenshot({ path: "test-results/booking.png", fullPage: true });
  await guest.getByRole("button", { name: "Reserve tickets" }).click();
  await expect(guest.getByText("Complete checkout")).toBeVisible();
  await guest.screenshot({ path: "test-results/checkout.png", fullPage: true });
  await guest.getByRole("button", { name: /Simulate payment/ }).click();
  await expect(guest.getByAltText("QR code")).toBeVisible();
  await guest.screenshot({ path: "test-results/ticket.png", fullPage: true });
  await guest
    .getByAltText("QR code")
    .screenshot({ path: "test-results/mobile-qr.png" });
  await guest.getByRole("button", { name: "Enlarge QR code" }).click();
  await expect(guest.getByRole("dialog").getByAltText("QR code")).toBeVisible();
  await guest.getByRole("button", { name: "Close" }).click();
  for (const width of [320, 375, 768, 1280]) {
    await guest.setViewportSize({ width, height: 850 });
    expect(
      await guest.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await guest.screenshot({ path: "test-results/wide.png", fullPage: true });
  const pdf = async (label: string) => {
    const wait = guest.waitForEvent("download");
    await guest.getByRole("button", { name: label }).click();
    const dl = await wait;
    if (label.includes("ticket")) await dl.saveAs("test-results/ticket.pdf");
    expect(
      readFileSync(await dl.path())
        .subarray(0, 4)
        .toString(),
    ).toBe("%PDF");
  };
  await pdf("Download ticket PDF");
  const t = (await q("select * from tte.tickets where event=$1", [e.id]))[0];
  await click("Share");
  page.once("dialog", (dialog) => dialog.accept());
  await click("Replace invitation link");
  await expect(page.getByLabel("Invitation link")).not.toHaveValue(invitation);
  const revised = await page.getByLabel("Invitation link").inputValue();
  await click("Close");
  const member = await browser.newPage({
    viewport: { width: 375, height: 812 },
  });
  await bridge(member, true);
  await member.goto(invitation);
  await expect(member.getByText("Invitation required")).toBeVisible();
  await member.goto(revised);
  await member
    .getByRole("link", { name: "Sign in", exact: true })
    .last()
    .click();
  await member.getByLabel("Email").fill(email);
  await member.getByLabel("Password").fill("test-only");
  await member.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(member).toHaveURL(revised);
  await expect(member.getByLabel("Full name")).toBeVisible();
  await member.goto("http://127.0.0.1:4173/work?staff=1");
  await member
    .getByRole("link", { name: "Listening Studio", exact: true })
    .click();
  await expect(member.getByLabel("Manual QR value")).toBeVisible();
  await member.screenshot({ path: "test-results/scanner.png", fullPage: true });
  await member.close();
  await page.getByRole("link", { name: "Scanner" }).click();
  for (const action of ["entry", "checkpoint", "exit"]) {
    await page.getByLabel("Action").selectOption(action);
    await page.getByLabel("Manual QR value").fill(t.token);
    await click("Submit scan");
    await expect(page.getByText("Valid", { exact: true })).toBeVisible();
  }
  // Move event boundaries to the observed scans instead of sleeping through the scheduled event.
  await q(
    "update tte.events set starts=i.entered,ends=i.exited from tte.intervals i where i.ticket=$1 and tte.events.id=$2",
    [t.id, e.id],
  );
  await q("select tte.jobs()");
  await guest.reload();
  await pdf("Download certificate PDF");
  await guest.getByRole("link", { name: /Verify certificate/ }).click();
  await expect(guest.getByText("Verified certificate")).toBeVisible();
  await expect(guest.getByText("Sample Attendee")).toBeVisible();
  await guest.close();
});
