const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const sanitizeHtml = require('sanitize-html');
const bcrypt = require('bcrypt');

const db = require('./db');
const { verifyLogin, requireLogin, requireAdmin, currentUserLocals } = require('./auth');
const { slugify, excerptFromHtml, todayISO } = require('./utils');
const { syncPost, syncAuthor, ensureSitemapUrl } = require('./publish');

const router = express.Router();
const PUBLIC = path.join(__dirname, '..', 'public');

router.use(currentUserLocals);

// ── File uploads ────────────────────────────────────────────────
function makeUploader(subdir) {
  const dest = path.join(PUBLIC, 'uploads', subdir);
  fs.mkdirSync(dest, { recursive: true });
  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, dest),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const base = slugify(path.basename(file.originalname, ext)).slice(0, 40);
      cb(null, `${Date.now()}-${base}${ext}`);
    },
  });
  return multer({
    storage,
    limits: { fileSize: 8 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      const ok = /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype);
      cb(ok ? null : new Error('Only JPEG, PNG, WEBP or GIF images are allowed.'), ok);
    },
  });
}
const uploadPostImage = makeUploader('posts');
const uploadAuthorPhoto = makeUploader('authors');

function sanitizeBody(html) {
  return sanitizeHtml(html || '', {
    allowedTags: ['p','br','strong','em','u','s','h2','h3','h4','ul','ol','li','a','img','blockquote','figure','figcaption','table','thead','tbody','tr','th','td'],
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height'],
      '*': ['style'],
    },
    allowedStyles: { '*': { 'text-align': [/^left$|^right$|^center$/] } },
    transformTags: { a: sanitizeHtml.simpleTransform('a', { rel: 'noopener', target: '_blank' }) },
  });
}

// ── Auth ────────────────────────────────────────────────────────
router.get('/login', (req, res) => {
  if (req.session.userId) return res.redirect('/admin');
  res.render('admin/login', { error: null, layout: false });
});

router.post('/login', (req, res) => {
  const user = verifyLogin(req.body.email, req.body.password);
  if (!user) return res.render('admin/login', { error: 'Incorrect email or password.', layout: false });
  req.session.userId = user.id;
  req.session.name = user.name;
  req.session.role = user.role;
  res.redirect('/admin');
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/admin/login'));
});

router.use(requireLogin);

// ── Dashboard ───────────────────────────────────────────────────
router.get('/', (req, res) => {
  const posts = db.prepare(`
    SELECT posts.*, authors.name AS author_name
    FROM posts LEFT JOIN authors ON authors.id = posts.author_id
    ORDER BY posts.updated_at DESC
  `).all();
  res.render('admin/dashboard', { posts });
});

// ── Posts ───────────────────────────────────────────────────────
function authorOptions() {
  return db.prepare('SELECT id, name, title FROM authors WHERE archived = 0 ORDER BY name').all();
}

router.get('/posts/new', (req, res) => {
  res.render('admin/post-editor', { post: null, authors: authorOptions() });
});

router.get('/posts/:id/edit', (req, res) => {
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!post) return res.status(404).send('Post not found.');
  res.render('admin/post-editor', { post, authors: authorOptions() });
});

router.post('/posts', uploadPostImage.single('featured_image'), async (req, res) => {
  try {
    await savePost(null, req);
    res.redirect('/admin');
  } catch (e) {
    res.status(400).send(e.message);
  }
});

router.post('/posts/:id', uploadPostImage.single('featured_image'), async (req, res) => {
  try {
    await savePost(req.params.id, req);
    res.redirect('/admin');
  } catch (e) {
    res.status(400).send(e.message);
  }
});

async function savePost(id, req) {
  const b = req.body;
  const title = (b.title || '').trim();
  if (!title) throw new Error('Title is required.');

  const bodyHtml = sanitizeBody(b.body_html);
  const slug = (b.slug && slugify(b.slug)) || slugify(title);
  const excerpt = (b.excerpt || '').trim() || excerptFromHtml(bodyHtml);
  const status = b.status === 'published' ? 'published' : 'draft';
  const now = new Date().toISOString();

  const existing = id ? db.prepare('SELECT * FROM posts WHERE id = ?').get(id) : null;
  const wasPublished = existing && existing.status === 'published';
  const featuredImage = req.file ? `/uploads/posts/${req.file.filename}` : (existing ? existing.featured_image : null);
  const publishedAt = status === 'published' ? (existing && existing.published_at ? existing.published_at : todayISO()) : (existing ? existing.published_at : null);

  const dupe = db.prepare('SELECT id FROM posts WHERE slug = ? AND id != ?').get(slug, id || 0);
  if (dupe) throw new Error(`The slug "${slug}" is already used by another post.`);

  // FAQ pairs arrive as same-name repeated fields: faq_question[], faq_answer[].
  // Multer/qs gives a single string if there's only one of each, or an array
  // once there's more than one — normalize both cases, then drop empty rows.
  const toArray = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  const faqQuestions = toArray(b.faq_question);
  const faqAnswers = toArray(b.faq_answer);
  const faqPairs = faqQuestions
    .map((q, i) => ({ question: (q || '').trim(), answer: (faqAnswers[i] || '').trim() }))
    .filter(p => p.question && p.answer);
  const faqJson = faqPairs.length ? JSON.stringify(faqPairs) : null;

  const fields = {
    slug, title, excerpt, body_html: bodyHtml,
    featured_image: featuredImage,
    category: (b.category || '').trim() || 'Guides',
    tags: (b.tags || '').trim(),
    author_id: b.author_id || null,
    reviewed_by_id: b.reviewed_by_id || null,
    meta_title: (b.meta_title || '').trim() || null,
    meta_description: (b.meta_description || '').trim() || null,
    canonical_url: (b.canonical_url || '').trim() || null,
    og_image: featuredImage,
    faq_json: faqJson,
    status, published_at: publishedAt, updated_at: now,
  };

  let postId = id;
  if (id) {
    db.prepare(`UPDATE posts SET slug=@slug, title=@title, excerpt=@excerpt, body_html=@body_html,
      featured_image=@featured_image, category=@category, tags=@tags, author_id=@author_id,
      reviewed_by_id=@reviewed_by_id, meta_title=@meta_title, meta_description=@meta_description,
      canonical_url=@canonical_url, og_image=@og_image, faq_json=@faq_json, status=@status, published_at=@published_at,
      updated_at=@updated_at WHERE id=@id`).run({ ...fields, id });
  } else {
    const info = db.prepare(`INSERT INTO posts
      (slug, title, excerpt, body_html, featured_image, category, tags, author_id, reviewed_by_id,
       meta_title, meta_description, canonical_url, og_image, faq_json, status, published_at, updated_at, created_by_user_id)
      VALUES (@slug, @title, @excerpt, @body_html, @featured_image, @category, @tags, @author_id, @reviewed_by_id,
       @meta_title, @meta_description, @canonical_url, @og_image, @faq_json, @status, @published_at, @updated_at, @created_by_user_id)`)
      .run({ ...fields, created_by_user_id: req.session.userId });
    postId = info.lastInsertRowid;
  }

  const oldSlug = existing ? existing.slug : null;
  if (status === 'published') {
    await syncPost(postId);
  } else if (wasPublished) {
    // Was live, just unpublished/saved back to draft — drop it from the live site.
    removeStaticPost(oldSlug);
    const { renderBlogListing } = require('./publish');
    await renderBlogListing();
  }
}

function removeStaticPost(slug) {
  if (!slug) return;
  const flat = path.join(PUBLIC, 'blog', `${slug}.html`);
  const dir = path.join(PUBLIC, 'blog', slug);
  if (fs.existsSync(flat)) fs.unlinkSync(flat);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

router.post('/posts/:id/delete', async (req, res) => {
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (post) {
    removeStaticPost(post.slug);
    db.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
    const { renderBlogListing } = require('./publish');
    await renderBlogListing();
  }
  res.redirect('/admin');
});

// ── Authors ─────────────────────────────────────────────────────
router.get('/authors', (req, res) => {
  const authors = db.prepare('SELECT * FROM authors ORDER BY archived, name').all();
  res.render('admin/authors', { authors });
});

router.get('/authors/new', (req, res) => {
  res.render('admin/author-editor', { author: null });
});

router.get('/authors/:id/edit', (req, res) => {
  const author = db.prepare('SELECT * FROM authors WHERE id = ?').get(req.params.id);
  if (!author) return res.status(404).send('Author not found.');
  res.render('admin/author-editor', { author });
});

router.post('/authors', uploadAuthorPhoto.single('photo'), async (req, res) => {
  try {
    await saveAuthor(null, req);
    res.redirect('/admin/authors');
  } catch (e) {
    res.status(400).send(e.message);
  }
});

router.post('/authors/:id', uploadAuthorPhoto.single('photo'), async (req, res) => {
  try {
    await saveAuthor(req.params.id, req);
    res.redirect('/admin/authors');
  } catch (e) {
    res.status(400).send(e.message);
  }
});

async function saveAuthor(id, req) {
  const b = req.body;
  const name = (b.name || '').trim();
  if (!name) throw new Error('Name is required.');
  const slug = (b.slug && slugify(b.slug)) || slugify(name);

  const dupe = db.prepare('SELECT id FROM authors WHERE slug = ? AND id != ?').get(slug, id || 0);
  if (dupe) throw new Error(`The slug "${slug}" is already used by another author.`);

  const existing = id ? db.prepare('SELECT * FROM authors WHERE id = ?').get(id) : null;
  const photo = req.file ? `/uploads/authors/${req.file.filename}` : (existing ? existing.photo : null);

  const fields = {
    slug, name,
    title: (b.title || '').trim() || null,
    short_bio: (b.short_bio || '').trim() || null,
    long_bio: (b.long_bio || '').trim() || null,
    photo,
    credentials: (b.credentials || '').trim() || null,
    years_experience: (b.years_experience || '').trim() || null,
    expertise: (b.expertise || '').trim() || null,
    linkedin_url: (b.linkedin_url || '').trim() || null,
    updated_at: new Date().toISOString(),
  };

  let authorId = id;
  if (id) {
    db.prepare(`UPDATE authors SET slug=@slug, name=@name, title=@title, short_bio=@short_bio,
      long_bio=@long_bio, photo=@photo, credentials=@credentials, years_experience=@years_experience,
      expertise=@expertise, linkedin_url=@linkedin_url, updated_at=@updated_at WHERE id=@id`)
      .run({ ...fields, id });
  } else {
    const info = db.prepare(`INSERT INTO authors
      (slug, name, title, short_bio, long_bio, photo, credentials, years_experience, expertise, linkedin_url, updated_at)
      VALUES (@slug, @name, @title, @short_bio, @long_bio, @photo, @credentials, @years_experience, @expertise, @linkedin_url, @updated_at)`)
      .run(fields);
    authorId = info.lastInsertRowid;
  }
  await syncAuthor(authorId);
}

router.post('/authors/:id/archive', (req, res) => {
  db.prepare('UPDATE authors SET archived = 1 WHERE id = ?').run(req.params.id);
  res.redirect('/admin/authors');
});

router.post('/authors/:id/unarchive', (req, res) => {
  db.prepare('UPDATE authors SET archived = 0 WHERE id = ?').run(req.params.id);
  res.redirect('/admin/authors');
});

// ── Users (admin only) ─────────────────────────────────────────
router.get('/users', requireAdmin, (req, res) => {
  const users = db.prepare('SELECT id, name, email, role, created_at FROM users ORDER BY name').all();
  res.render('admin/users', { users });
});

router.post('/users', requireAdmin, (req, res) => {
  const name = (req.body.name || '').trim();
  const email = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';
  const role = req.body.role === 'admin' ? 'admin' : 'writer';
  if (!name || !email || password.length < 8) {
    return res.status(400).send('Name, email and an 8+ character password are required.');
  }
  try {
    db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(name, email, bcrypt.hashSync(password, 12), role);
    res.redirect('/admin/users');
  } catch (e) {
    res.status(400).send(e.message.includes('UNIQUE') ? 'That email is already registered.' : e.message);
  }
});

router.post('/users/:id/delete', requireAdmin, (req, res) => {
  if (Number(req.params.id) === req.session.userId) return res.status(400).send("You can't delete your own account while logged in.");
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.redirect('/admin/users');
});

module.exports = router;
