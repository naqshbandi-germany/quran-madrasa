import assert from "node:assert/strict";
import { test } from "node:test";

import { fileKindOf, parseVideoUrl, showsInline } from "../src/lib/course-media.ts";

test("YouTube-Links in allen gaengigen Formen", () => {
  const id = "dQw4w9WgXcQ";
  for (const url of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}`,
    `https://m.youtube.com/watch?v=${id}&feature=share`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/embed/${id}`,
  ]) {
    const ref = parseVideoUrl(url);
    assert.equal(ref?.provider, "youtube", url);
    assert.equal(ref?.embedUrl, `https://www.youtube-nocookie.com/embed/${id}`);
  }
});

test("YouTube mit Startzeit", () => {
  assert.equal(parseVideoUrl("https://youtu.be/dQw4w9WgXcQ?t=42")?.embedUrl, "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=42");
});

test("Vimeo ohne Tracking", () => {
  assert.equal(parseVideoUrl("https://vimeo.com/123456789")?.embedUrl, "https://player.vimeo.com/video/123456789?dnt=1");
});

test("fremde oder kaputte Adressen werden abgelehnt", () => {
  for (const url of [
    "javascript:alert(1)",
    "https://example.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com/watch?v=zu-kurz",
    "https://youtube.com/watch?v=dQw4w9WgXcQ\"><script>",
    "https://evil-youtube.com/watch?v=dQw4w9WgXcQ",
    "kein link",
  ]) {
    assert.equal(parseVideoUrl(url), null, url);
  }
});

test("Dateiart und Vorschau", () => {
  assert.equal(fileKindOf("application/pdf"), "pdf");
  assert.equal(fileKindOf("audio/mp4"), "audio");
  assert.equal(fileKindOf("video/webm"), "video");
  assert.equal(fileKindOf("application/msword"), "doc");
  assert.equal(showsInline("image/png"), true);
  assert.equal(showsInline("application/vnd.ms-excel"), false);
});
