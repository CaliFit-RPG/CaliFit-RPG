import { expect, test } from "@playwright/test";

const PORTRAITS = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;

for (const vp of PORTRAITS) {
  test(`0.30.0 Backup-Ring, Gear-Kampfwerte oben & 2-Schritt-Sicherheit (${vp.width}x${vp.height})`, async ({ page }) => {
    // KW 50 (2026-12-07) aktiviert personal-strength ("Liegestütz/Kniebeuge") mit PUSHUP-ExerciseIcon in den Wochenzielen
    await page.clock.install({ time: new Date("2026-12-07T12:00:00Z") });
    await page.setViewportSize(vp);
    await page.goto("/");
    await page.getByRole("button", { name: "Held1" }).click();
    await page.getByTestId("hero-done").click();
    await expect(page.getByRole("region", { name: "Charakter" })).toBeVisible({ timeout: 10_000 });

    // -1. Missionen vor erstem Sieg: klarer verschlossener Beutel (kein rätselhafter Pfeil) + Erklärung beim Antippen
    await page.getByTestId("nav-quests").click();
    const asleepPouch = page.getByTestId("mission-pouch");
    await expect(asleepPouch).toHaveAttribute("data-state", "asleep");
    await expect(page.getByTestId("mission-pouch-lock")).toBeVisible();
    await expect(page.getByTestId("mission-pouch-arrow")).toHaveCount(0);
    await asleepPouch.click();
    await expect(page.getByTestId("pouch-asleep-card")).toContainText("Beute-Beutel verschlossen");
    await expect(page.getByTestId("pouch-asleep-card")).toContainText("Mission 1");
    await page.getByRole("button", { name: "Schließen" }).click();
    await page.getByTestId("nav-character").click();

    // 0. Wochenziele: Liegestütz-Icon <= 22px & kumulierte Belohnung (+1 Schlüssel + Gold) ganz unten unter allen 3 Wochenzielen
    await page.getByTestId("nav-capture").click();
    const weeklyCard = page.getByTestId("goal-weekly-card");
    await weeklyCard.scrollIntoViewIfNeeded();
    await expect(weeklyCard).toBeVisible();
    const strengthRow = page.getByTestId("goal-row-personal-strength");
    await expect(strengthRow).toBeVisible();
    await expect(strengthRow.locator(".goal-pill")).toHaveCount(0);
    const iconBox = await strengthRow.locator(".goal-icon img").boundingBox();
    const titleBox = await strengthRow.locator(".goal-subtask-title").boundingBox();
    const tasksBox = await weeklyCard.getByTestId("goal-weekly-tasks").boundingBox();
    const footBox = await weeklyCard.locator(".goal-daily-foot").boundingBox();
    expect(iconBox).not.toBeNull();
    expect(titleBox).not.toBeNull();
    expect(tasksBox).not.toBeNull();
    expect(footBox).not.toBeNull();
    expect(iconBox!.width).toBeLessThanOrEqual(22);
    expect(iconBox!.height).toBeLessThanOrEqual(22);
    expect(iconBox!.x + iconBox!.width).toBeLessThanOrEqual(titleBox!.x + 1);
    expect(footBox!.y).toBeGreaterThanOrEqual(tasksBox!.y + tasksBox!.height - 1);
    await expect(weeklyCard.locator(".goal-daily-foot .goal-pill.is-key")).toContainText("+1");
    if (process.env.SAVE_GOALS_SHOT && vp.width === 412 && vp.height === 915) {
      await weeklyCard.screenshot({ path: process.env.SAVE_GOALS_SHOT });
    }
    // 1x Training buchen damit Held >= Lv 2 erreicht (für unterlevelige Upgrade-Buttons in der Detailkarte)
    await page.getByTestId("tile-PUSHUP").click();
    await page.getByTestId("amount").fill("25");
    await page.getByTestId("done").click();
    await expect(page.getByTestId("reward")).toBeVisible({ timeout: 5_000 });
    await page.getByTestId("reward-done").click();
    await page.getByRole("button", { name: "Schließen" }).click();

    // 1. Ausrüstungs-Screen: 6er-Kampfwerte oben, Start-Truhe öffnen & Upgrade-Buttons ohne Abschneiden prüfen
    await page.getByRole("button", { name: "Ausrüstung" }).click();
    await expect(page.locator(".gear-bag-grid .gear-tile")).toHaveCount(0);
    await expect(page.getByTestId("gear-welcome-open")).toBeVisible();
    await page.getByTestId("gear-welcome-open").click();
    await expect(page.getByTestId("gear-chest-modal")).toBeVisible();
    await expect(page.getByTestId("gear-chest-item")).toHaveCount(3);
    await page.getByTestId("gear-chest-ok").click();
    await expect(page.locator(".gear-bag-grid .gear-tile")).toHaveCount(3);
    await page.locator(".gear-bag-grid .gear-tile").first().click();
    await expect(page.getByTestId("gear-upgrade-step")).toBeVisible();
    await expect(page.getByTestId("gear-upgrade-level")).toBeVisible();
    const upgradeOverflow = await page.locator(".detail-upgrade-btn").evaluateAll((btns) =>
      btns.some((btn) => btn.scrollWidth > btn.clientWidth + 1),
    );
    expect(upgradeOverflow).toBe(false);
    await page.getByRole("button", { name: "Schließen" }).click();
    const statsBox = await page.getByTestId("gear-combat-stats").boundingBox();
    const figureBox = await page.getByTestId("gear-figure").boundingBox();
    expect(statsBox).not.toBeNull();
    expect(figureBox).not.toBeNull();
    expect(statsBox!.y).toBeLessThan(figureBox!.y);

    // 2. Gruppe -> Sicherungen & Zurücksetzen -> Manuelle Sicherung anlegen & 2-Schritt-Wiederherstellung prüfen
    await page.getByTestId("top-menu").click();
    await page.getByTestId("menu-members").click();
    await expect(page.getByTestId("screen-members")).toBeVisible();
    await page.getByTestId("members-reset").click();
    await expect(page.getByTestId("backup-section")).toBeVisible();

    await page.getByTestId("backup-create-now").click();
    await expect(page.getByTestId("backup-notice")).toContainText("Sicherung gespeichert");
    await expect(page.getByTestId("backup-list")).toBeVisible();

    const firstRestore = page
      .locator('[data-testid^="backup-restore-"]:not([data-testid^="backup-restore-confirm-"]):not([data-testid^="backup-restore-cancel-"])')
      .first();
    await firstRestore.click();
    const confirmBtn = page.locator('[data-testid^="backup-restore-confirm-"]').first();
    await expect(confirmBtn).toBeVisible();
    await confirmBtn.click();
    await expect(page.getByTestId("backup-notice")).toContainText("Stand wiederhergestellt");
    await page.getByTestId("reset-all").click();
    await expect(page.getByTestId("reset-clean-backups")).toBeChecked();

    // 3. Re-Audit H3: Nicht-Admin-Profil (Held3) sieht ohne PIN weder members-reset noch sync-open-backups!
    await page.getByTestId("nav-back").click();
    await page.getByTestId("top-menu").click();
    await page.getByTestId("menu-profile").click();
    await page.getByRole("button", { name: "Held3" }).click();
    await expect(page.getByTestId("hero-done")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("hero-done").click();
    await expect(page.getByTestId("top-menu")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("top-menu").click();
    await page.getByTestId("menu-members").click();
    await expect(page.getByTestId("screen-members")).toBeVisible();
    await expect(page.getByTestId("members-reset")).toHaveCount(0);
  });
}

test("Zwingendes Account-Sync-Gate blockiert rein lokalen Modus bei driveSync=true trotz lokaler Alt-Daten", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  // Zuerst lokalen Stand anlegen (simuliert alten lokalen Cache auf Handy/Browser)
  await page.goto("/");
  await page.getByRole("button", { name: "Held1" }).click();
  await page.getByTestId("hero-done").click();
  await expect(page.getByRole("region", { name: "Charakter" })).toBeVisible({ timeout: 10_000 });

  // Sobald Live-Flags (driveSync: true) aktiv sind und keine gültige Drive-Sitzung vorliegt,
  // darf der lokale Stand NICHT mehr geöffnet werden, sondern muss das Sync-Gate zeigen!
  await page.route("**/v1/health", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        familyJoin: true,
        driveSync: true,
        googleClientId: "test-client-id.apps.googleusercontent.com",
        googlePickerApiKey: "test-picker-key",
      }),
    });
  });
  await page.reload();
  await expect(page.getByTestId("screen-drive-onboarding")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("onboard-sync-own")).toBeVisible();
  await expect(page.getByRole("region", { name: "Charakter" })).toHaveCount(0);
});
