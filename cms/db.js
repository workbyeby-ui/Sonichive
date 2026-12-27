const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DB_PATH = path.join(__dirname, 'data.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'writer', -- 'admin' | 'writer'
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS authors (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    slug             TEXT NOT NULL UNIQUE,
    name             TEXT NOT NULL,
    title            TEXT,
    short_bio        TEXT,
    long_bio         TEXT,
    photo            TEXT,
    credentials      TEXT,
    years_experience TEXT,
    expertise        TEXT,
    linkedin_url     TEXT,
    archived         INTEGER NOT NULL DEFAULT 0,
    created_at       TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS posts (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    slug               TEXT NOT NULL UNIQUE,
    title              TEXT NOT NULL,
    excerpt            TEXT,
    body_html          TEXT,
    featured_image     TEXT,
    category           TEXT,
    tags               TEXT,
    author_id          INTEGER REFERENCES authors(id),
    reviewed_by_id     INTEGER REFERENCES authors(id),
    meta_title         TEXT,
    meta_description   TEXT,
    canonical_url      TEXT,
    og_image           TEXT,
    status             TEXT NOT NULL DEFAULT 'draft', -- 'draft' | 'published'
    published_at       TEXT,
    updated_at         TEXT NOT NULL DEFAULT (datetime('now')),
    created_at         TEXT NOT NULL DEFAULT (datetime('now')),
    created_by_user_id INTEGER REFERENCES users(id)
  );

  CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status);
  CREATE INDEX IF NOT EXISTS idx_posts_author ON posts(author_id);
`);

// Lightweight migration: CREATE TABLE IF NOT EXISTS above won't add columns
// to a posts table that already existed before this field was introduced.
const postColumns = db.prepare("PRAGMA table_info(posts)").all().map(c => c.name);
if (!postColumns.includes('faq_json')) {
  db.exec('ALTER TABLE posts ADD COLUMN faq_json TEXT');
}

module.exports = db;
