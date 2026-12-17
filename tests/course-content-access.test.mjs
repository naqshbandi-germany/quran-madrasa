// Automatische Tests fuer die Zugriffsregeln des Kursaufbaus (Entscheidung E5).
// Laufen mit dem in Node eingebauten Test-Runner: npm test
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canSeeItem,
  canSeeSection,
  isUpcomingSection,
  modeOf,
  safeUrl,
  showsContent,
} from "../src/lib/course-content-access.ts";

const now = new Date("2027-01-10T12:00:00Z");
const past = new Date("2027-01-01T00:00:00Z");
const future = new Date("2027-02-01T00:00:00Z");
const section = (over = {}) => ({ isHidden: false, availableFrom: null, audience: "PARTICIPANTS", ...over });
const item = (over = {}) => ({ isHidden: false, availableFrom: null, ...over });

test("kein Eintrag bedeutet OFF", () => {
  assert.equal(modeOf(null), "OFF");
  assert.equal(modeOf(undefined), "OFF");
  assert.equal(modeOf({ mode: "TEAM" }), "TEAM");
});

test("Schalter: TEAM nur fuer das Team, ON auch fuer Teilnehmer", () => {
  assert.equal(showsContent("OFF", "staff"), false);
  assert.equal(showsContent("TEAM", "staff"), true);
  assert.equal(showsContent("TEAM", "participant"), false);
  assert.equal(showsContent("ON", "participant"), true);
  assert.equal(showsContent("ON", "staff"), true);
  // Gaeste und Oeffentlichkeit kommen erst mit Phase 6
  assert.equal(showsContent("ON", "guest"), false);
  assert.equal(showsContent("ON", "public"), false);
});

test("Team sieht auch verborgene und spaetere Abschnitte und Inhalte", () => {
  assert.equal(canSeeSection("staff", section({ isHidden: true }), now), true);
  assert.equal(canSeeSection("staff", section({ availableFrom: future }), now), true);
  assert.equal(canSeeItem("staff", item({ isHidden: true }), section({ isHidden: true }), now), true);
});

test("Teilnehmer sehen nur sichtbare und freigegebene Abschnitte", () => {
  assert.equal(canSeeSection("participant", section(), now), true);
  assert.equal(canSeeSection("participant", section({ isHidden: true }), now), false);
  assert.equal(canSeeSection("participant", section({ availableFrom: future }), now), false);
  assert.equal(canSeeSection("participant", section({ availableFrom: past }), now), true);
});

test("Unterabschnitt folgt seinem Oberabschnitt", () => {
  assert.equal(canSeeSection("participant", section(), now, section({ isHidden: true })), false);
  assert.equal(canSeeSection("participant", section(), now, section({ availableFrom: future })), false);
  assert.equal(canSeeSection("participant", section(), now, section()), true);
});

test("Inhalt: verborgen oder spaeter freigegeben bleibt fuer Teilnehmer unsichtbar", () => {
  assert.equal(canSeeItem("participant", item(), section(), now), true);
  assert.equal(canSeeItem("participant", item({ isHidden: true }), section(), now), false);
  assert.equal(canSeeItem("participant", item({ availableFrom: future }), section(), now), false);
  // Sichtbarer Inhalt in verborgenem Abschnitt
  assert.equal(canSeeItem("participant", item(), section({ isHidden: true }), now), false);
});

test("Zielgruppen: Gaeste nur GUESTS/PUBLIC, Oeffentlichkeit nur PUBLIC", () => {
  assert.equal(canSeeSection("guest", section(), now), false);
  assert.equal(canSeeSection("guest", section({ audience: "GUESTS" }), now), true);
  assert.equal(canSeeSection("public", section({ audience: "GUESTS" }), now), false);
  assert.equal(canSeeSection("public", section({ audience: "PUBLIC" }), now), true);
});

test("Abschnitt mit Freigabe in der Zukunft erscheint als 'nicht verfuegbar', verborgener gar nicht", () => {
  assert.equal(isUpcomingSection("participant", section({ availableFrom: future }), now), true);
  assert.equal(isUpcomingSection("participant", section({ availableFrom: future, isHidden: true }), now), false);
  assert.equal(isUpcomingSection("participant", section({ availableFrom: past }), now), false);
  assert.equal(isUpcomingSection("staff", section({ availableFrom: future }), now), false);
});

test("Links nur mit http(s)", () => {
  assert.equal(safeUrl("https://example.org/seite"), "https://example.org/seite");
  assert.equal(safeUrl("http://example.org"), "http://example.org/");
  assert.equal(safeUrl("javascript:alert(1)"), null);
  assert.equal(safeUrl("data:text/html,x"), null);
  assert.equal(safeUrl("kein link"), null);
  assert.equal(safeUrl(""), null);
});
