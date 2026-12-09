/**
 * Alapihan Puutarha – kasvihuonekartan tallennus Google-taulukkoon.
 *
 * Asennus (tehdään kerran):
 *  1. Avaa jaettu Google-taulukko → Laajennukset → Apps Script.
 *  2. Poista valmis koodi ja liitä tämä tiedosto tilalle. Tallenna.
 *  3. Ota käyttöön → Uusi käyttöönotto → tyyppi "Verkkosovellus".
 *       Suorita käyttäjänä: Minä
 *       Kenellä on pääsy: Kuka tahansa
 *  4. Hyväksy oikeudet ja kopioi verkkosovelluksen URL (päättyy /exec).
 *  5. Perheen PIN-koodi: Projektin asetukset (rataskuvake) → Skriptin ominaisuudet
 *     → Lisää ominaisuus: nimi PIN, arvo = perheen koodi. Tallenna.
 *     (Koodin vaihto: muuta vain PIN-ominaisuuden arvo – uutta käyttöönottoa ei tarvita.)
 *     Koodi on vain täällä, ei julkisessa GitHub-koodissa.
 *
 * Päivitys (tehtävät): liitä tämä tiedosto vanhan tilalle, tallenna ja
 *   Ota käyttöön → Hallinnoi käyttöönottoja → kynä → Versio: Uusi versio → Ota käyttöön.
 *   Osoite (/exec) pysyy samana. Tehtävät-välilehti syntyy taulukkoon itsestään.
 *
 * The map reads all labels and saves one label with POST; both need the PIN.
 * Each section is one row on the "Kasvit" sheet; you can also edit
 * the plant and notes columns straight in the spreadsheet.
 */

const SHEET_NAME = "Kasvit";
const HEADERS = ["Koodi", "Paikka", "Kasvi", "Muistiinpanot", "Päivitetty", "Kirjaaja"];

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight("bold");
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(2, 320);
    sheet.setColumnWidth(3, 220);
    sheet.setColumnWidth(4, 320);
  } else if (sheet.getRange(1, HEADERS.length).getValue() === "") {
    // older sheets: add the "Kirjaaja" heading
    sheet.getRange(1, HEADERS.length).setValue(HEADERS[HEADERS.length - 1]).setFontWeight("bold");
  }
  return sheet;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Reading the plants needs the PIN too, so the map's public code can't be used
 *  to read the sheet. GET only answers that a PIN is needed. */
const VERSION = "2026-12-09 tasks";   // shows which code is live (open the /exec address)

function doGet() {
  return json_({ ok: false, error: "pin required", version: VERSION });
}

/** { sections: { "T4-S3": { species, note, at }, ... } } – all labels, for the map.
 *  at = when the row was last saved (milliseconds), from the "Päivitetty" column. */
function sections_() {
  const sheet = getSheet_();
  const rows = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues() : [];
  const sections = {};
  rows.forEach(([id, , species, note, when]) => {
    if (!id) return;
    const at = when instanceof Date ? when.getTime() : (Date.parse(when) || 0);
    sections[String(id)] = { species: String(species || ""), note: String(note || ""), at };
  });
  return sections;
}

/* ---------------- tasks (Tehtävät) ----------------
 * One row per task. Siirrot holds the moves as JSON:
 *   [{ from, fromName, to, toName, species, note }, ...]   (from / to = section codes)
 * Tila: "avoin" (open), "valmis" (done, kept as the ledger) or "peruttu" (cancelled).
 * Marking a task done also moves the plants on the "Kasvit" sheet. */
const TASK_SHEET = "Tehtävät";
const TASK_HEADERS = ["ID", "Nimi", "Kuvaus", "Määräpäivä", "Tekijä", "Siirrot", "Tila", "Luotu", "Luoja", "Valmis", "Kuittaaja"];

function getTaskSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(TASK_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(TASK_SHEET);
    sheet.getRange(1, 1, 1, TASK_HEADERS.length).setValues([TASK_HEADERS]).setFontWeight("bold");
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(2, 220);
    sheet.setColumnWidth(3, 320);
    sheet.setColumnWidth(6, 360);
  }
  return sheet;
}
const ms_ = v => (v instanceof Date ? v.getTime() : (Date.parse(v) || 0));

function tasks_() {
  const sheet = getTaskSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, TASK_HEADERS.length).getValues()
    .filter(r => r[0])
    .map(r => {
      let moves = [];
      try { moves = JSON.parse(r[5] || "[]"); } catch (e) { moves = []; }
      const due = r[3] instanceof Date ? Utilities.formatDate(r[3], Session.getScriptTimeZone(), "yyyy-MM-dd") : String(r[3] || "");
      return { id: String(r[0]), name: String(r[1]), desc: String(r[2]), due, worker: String(r[4]), moves,
        status: String(r[6] || "avoin"), created: ms_(r[7]), by: String(r[8]), doneAt: ms_(r[9]), doneBy: String(r[10]) };
    });
}
function findTaskRow_(sheet, id) {
  const last = sheet.getLastRow();
  if (last < 2) return -1;
  const ids = sheet.getRange(2, 1, last - 1, 1).getValues().map(r => String(r[0]));
  const i = ids.indexOf(String(id));
  return i < 0 ? -1 : i + 2;
}

/** Writes plant rows [id, name, species, note, date, by] to "Kasvit": updates a row
 *  with the same code, adds the rest. Call inside the script lock. */
function upsert_(rows) {
  const sheet = getSheet_();
  const last = sheet.getLastRow();
  const ids = last > 1 ? sheet.getRange(2, 1, last - 1, 1).getValues().map(r => String(r[0])) : [];
  const added = [];
  rows.forEach(row => {
    const idx = ids.indexOf(row[0]);
    if (idx >= 0) sheet.getRange(idx + 2, 1, 1, row.length).setValues([row]);
    else { added.push(row); ids.push(row[0]); }
  });
  if (added.length) sheet.getRange(last + 1, 1, added.length, added[0].length).setValues(added);
}

/** True when the family PIN sent by the map matches the PIN script property. */
function pinOk_(pin) {
  const expected = PropertiesService.getScriptProperties().getProperty("PIN");
  return !!expected && String(pin || "").trim() === expected.trim();
}

/** POST body (text/plain JSON): { id, name, species, note, pin, by } → upserts that section's row.
 *  Tasks: { action: "tasks", pin } → { ok, tasks }; { action: "taskSave", pin, by, task: { name, desc,
 *  due, worker, moves } } → { ok, id }; { action: "taskDone" | "taskCancel", pin, by, id }.
 *  { action: "check", pin } only checks the PIN (the map's opening screen).
 *  { action: "list", pin } returns all labels: { ok: true, sections }.
 *  { action: "saveMany", pin, by, rows: [{ id, name, species, note }, ...] } saves many
 *  rows in one go (several amppelit with the same plant). */
function doPost(e) {
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: "bad json" });
  }
  // a wrong PIN waits a moment, so guessing the code is slow
  if (!pinOk_(data.pin)) { Utilities.sleep(1500); return json_({ ok: false, error: "bad pin" }); }
  if (data.action === "check") return json_({ ok: true, checked: true });
  if (data.action === "list") return json_({ ok: true, sections: sections_() });
  if (data.action === "tasks") return json_({ ok: true, tasks: tasks_() });

  // a leading ' keeps text like "=..." from being run as a spreadsheet formula
  const plain = (v, max) => { const s = String(v || "").slice(0, max); return /^[=+\-@]/.test(s) ? "'" + s : s; };
  const by = plain(data.by, 60);
  const goodId = id => /^[A-Za-z0-9-]{1,20}$/.test(id);

  if (data.action === "taskSave") {
    const t = data.task || {};
    const moves = (Array.isArray(t.moves) ? t.moves : []).slice(0, 400).map(m => ({
      from: String(m.from || ""), fromName: String(m.fromName || "").slice(0, 200),
      to: String(m.to || ""), toName: String(m.toName || "").slice(0, 200),
      species: String(m.species || "").slice(0, 200), note: String(m.note || "").slice(0, 1000) }));
    if (!moves.length || moves.some(m => !goodId(m.from) || !goodId(m.to))) return json_({ ok: false, error: "bad moves" });
    if (!String(t.name || "").trim()) return json_({ ok: false, error: "name required" });
    const id = "T" + Date.now();
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      getTaskSheet_().appendRow([id, plain(t.name, 200), plain(t.desc, 2000), plain(t.due, 20), plain(t.worker, 60),
        JSON.stringify(moves), "avoin", new Date(), by, "", ""]);
    } finally { lock.releaseLock(); }
    return json_({ ok: true, id });
  }

  if (data.action === "taskDone" || data.action === "taskCancel") {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const sheet = getTaskSheet_();
      const row = findTaskRow_(sheet, data.id);
      if (row < 0) return json_({ ok: false, error: "no task" });
      const vals = sheet.getRange(row, 1, 1, TASK_HEADERS.length).getValues()[0];
      if (String(vals[6]) !== "avoin") return json_({ ok: true, already: String(vals[6]) });
      if (data.action === "taskDone") {
        // move the plants: each "to" spot gets the plant; a "from" spot is emptied
        // unless another move in this task puts a plant there
        let moves = [];
        try { moves = JSON.parse(vals[5] || "[]"); } catch (e) { moves = []; }
        const now = new Date(), out = {};
        moves.forEach(m => { if (!(m.from in out)) out[m.from] = [m.from, plain(m.fromName, 200), "", "", now, by]; });
        moves.forEach(m => { out[m.to] = [m.to, plain(m.toName, 200), plain(m.species, 200), plain(m.note, 1000), now, by]; });
        const rows = Object.values(out).filter(r => goodId(r[0]));
        if (rows.length) upsert_(rows);
      }
      sheet.getRange(row, 7, 1, 5).setValues([[data.action === "taskDone" ? "valmis" : "peruttu", vals[7], vals[8], new Date(), by]]);
    } finally { lock.releaseLock(); }
    return json_({ ok: true });
  }
  const items = data.action === "saveMany" ? (Array.isArray(data.rows) ? data.rows.slice(0, 400) : []) : [data];
  const rows = [];
  for (const it of items) {
    const id = String((it && it.id) || "").trim();
    if (!/^[A-Za-z0-9-]{1,20}$/.test(id)) return json_({ ok: false, error: "bad id" });
    rows.push([id, plain(it.name, 200), plain(it.species, 200), plain(it.note, 1000), new Date(), by]);
  }
  if (!rows.length) return json_({ ok: false, error: "nothing to save" });

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    upsert_(rows);
  } finally {
    lock.releaseLock();
  }
  return json_({ ok: true, saved: rows.length });
}
