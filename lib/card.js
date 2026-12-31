// Strict TapeTape Service Account message/card builder & sanitizer.
// Enforces all official limits from https://service.tapetape.org/docs:
// - title: 1..60 chars, no newlines
// - text: 1..4000 chars
// - fields: max 10 rows, [name (1..20, no newlines), value (1..200, no newlines)]
// - buttons: max 4 rows, max 3 per row, label (1..20, no newlines), data <= 256 UTF-8 bytes
// - empty fields / buttons arrays MUST be omitted

function oneLine(str, maxLen) {
  const s = String(str ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!s) return '';
  const chars = Array.from(s);
  if (chars.length <= maxLen) return s;
  return chars.slice(0, Math.max(1, maxLen - 1)).join('') + '…';
}

function utf8Bytes(str) {
  return new TextEncoder().encode(str).length;
}

export function clampText(str, maxLen = 4000) {
  const s = String(str ?? '').trim();
  if (!s) return '';
  const chars = Array.from(s);
  if (chars.length <= maxLen) return s;
  return chars.slice(0, maxLen - 1).join('') + '…';
}

export function buildCard({ title, text, fields, buttons, image } = {}) {
  const msg = {};

  if (title !== undefined) {
    const cleanTitle = oneLine(title, 60);
    if (cleanTitle) msg.title = cleanTitle;
  }

  if (text !== undefined) {
    const cleanText = clampText(text, 4000);
    if (cleanText) msg.text = cleanText;
  }

  if (Array.isArray(fields) && fields.length > 0) {
    const cleanFields = [];
    for (const row of fields) {
      if (!Array.isArray(row) || row.length < 2) continue;
      const k = oneLine(row[0], 20);
      const v = oneLine(row[1], 200);
      if (k && v) cleanFields.push([k, v]);
      if (cleanFields.length >= 10) break;
    }
    if (cleanFields.length > 0) msg.fields = cleanFields;
  }

  if (Array.isArray(buttons) && buttons.length > 0) {
    const cleanRows = [];
    for (const row of buttons) {
      if (!Array.isArray(row)) continue;
      const cleanRow = [];
      for (const btn of row) {
        if (!btn || typeof btn !== 'object') continue;
        const label = oneLine(btn.label, 20);
        if (!label) continue;
        if (btn.url && typeof btn.url === 'string') {
          if (/^(https:\/\/|tape:\/\/)/.test(btn.url) && btn.url.length <= 2048) {
            cleanRow.push({ label, url: btn.url });
          }
        } else if (btn.data !== undefined && btn.data !== null) {
          const data = String(btn.data);
          if (data.length > 0 && utf8Bytes(data) <= 256) {
            cleanRow.push({ label, data });
          }
        }
        if (cleanRow.length >= 3) break;
      }
      if (cleanRow.length > 0) cleanRows.push(cleanRow);
      if (cleanRows.length >= 4) break;
    }
    if (cleanRows.length > 0) msg.buttons = cleanRows;
  }

  if (image !== undefined) {
    msg.image = image;
  }

  // Ensure at least text or title is present
  if (!msg.text && !msg.title && !msg.image) {
    msg.text = 'OK';
  }
  return msg;
}
