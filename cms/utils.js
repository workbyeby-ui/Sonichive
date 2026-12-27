function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function stripHtml(html) {
  return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function excerptFromHtml(html, maxLen = 160) {
  const text = stripHtml(html);
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen).replace(/\s+\S*$/, '') + '…';
}

function readTimeMinutes(html) {
  const words = stripHtml(html).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

function monthDisplay(isoDate) {
  if (!isoDate) return '';
  const d = new Date(isoDate + (isoDate.length <= 10 ? 'T00:00:00Z' : ''));
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function monthDisplayLong(isoDate) {
  if (!isoDate) return '';
  const d = new Date(isoDate + (isoDate.length <= 10 ? 'T00:00:00Z' : ''));
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

module.exports = { slugify, stripHtml, excerptFromHtml, readTimeMinutes, monthDisplay, monthDisplayLong, todayISO };
