const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const db = require('./db');
const { monthDisplay, monthDisplayLong, readTimeMinutes, todayISO } = require('./utils');

const ROOT = path.join(__dirname, '..');
const VIEWS = path.join(ROOT, 'views');
const PUBLIC = path.join(ROOT, 'public');

// Kept in sync with the fallback array inside views/pages/blog.ejs (see the
// comment there). This copy lets the CMS merge legacy + database posts
// whenever it regenerates the listing page; the one inside blog.ejs is only
// used when the page is rendered with no `posts` data at all (e.g. the
// generic build-static.js site rebuild).
const LEGACY_POSTS = [
  { href:'/blog/outdoor-pod-size-guide', img:'images/Pods/OutDoor Pods/Outdoor Pod XL.webp', imgAlt:'SonicHive 4-, 6- and 8-person outdoor acoustic pods compared', category:'Pod Guides', title:'Outdoor Pods: 4-Person vs. 6-Person vs. 8-Person — Which Size Suits Your Space?', excerpt:'Gardens, terraces and courtyards are becoming real workspaces across the UAE — but picking the wrong outdoor pod size is the easiest mistake to make. We compare the 4-, 6- and 8-person models by footprint, best use case, climate performance and access, so you order the right size the first time.', dateISO:'2026-11-20', dateDisplay:'Nov 2026', readTime:'6 min read', author:'SonicHive Team' },
  { href:'/blog/vrt-vs-vr-pods', img:'images/Pods/All Pods Image/VR all pods.webp', imgAlt:'VRT and VR acoustic pod series comparison', category:'Pod Guides', title:'VRT vs VR Series Acoustic Pods: Which Is Right for Your Dubai Office in 2026?', excerpt:'Two premium acoustic pod series — very different results. The VRT offers plug-and-play simplicity for teams of 1 to 6, while the VR delivers a bespoke modular experience in five sizes from S to XXL. We compare noise reduction performance, installation time, footprint, and total cost so you can make the right decision for your UAE workspace without endless back-and-forth with sales teams.', dateISO:'2026-05-15', dateDisplay:'May 2026', readTime:'5 min read', author:'SonicHive Team' },
  { href:'/blog/outdoor-acoustic-pods-dubai', img:'images/Pods/OutDoor Pods/Outdoor pod - L.webp', imgAlt:'Outdoor acoustic pod in a Dubai garden setting', category:'Design &amp; Engineering', title:'Outdoor Acoustic Pods in Dubai: The Complete Guide to Backyard Silence Booths in the UAE', excerpt:"Dubai's climate makes outdoor workspaces both appealing and acoustically challenging. SonicHive's Backyard Silence Booth is Grade III waterproof, thermally insulated, and air-conditioned — purpose-built to withstand 45°C summers while delivering 30 ±5 dB of acoustic isolation. We explain the engineering behind every panel, the installation process, and why hotels, villas, and commercial courtyards across the UAE are adding outdoor pods to their spaces.", dateISO:'2026-04-28', dateDisplay:'Apr 2026', readTime:'6 min read', author:'SonicHive Team' },
  { href:'/blog/open-plan-office-productivity', img:'images/Pods/All Pods Image/silent-cabin-corner-office_1766364913684.webp', imgAlt:'Acoustic pod in a corner office setting', category:'Productivity', title:'5 Signs Your Open-Plan Office Is Quietly Destroying Team Productivity (And the Fix)', excerpt:'Missed deadlines, back-to-back calls taken in corridors, and employees wearing noise-cancelling headphones all day — these are not personality quirks, they are symptoms of a broken acoustic environment. Studies by the British Journal of Psychology show that irrelevant background speech reduces cognitive performance by up to 67%. Here are five warning signs your UAE office has an acoustic problem, and exactly how soundproof pods solve each one.', dateISO:'2026-04-10', dateDisplay:'Apr 2026', readTime:'4 min read', author:'SonicHive Team' },
  { href:'/blog/30db-noise-reduction-explained', img:'images/Pods/All Pods Image/VRT Silence Pod.webp', imgAlt:'VRT silence pod demonstrating noise reduction', category:'Acoustics', title:'What Does 30 ±5 dB Noise Reduction Actually Mean for Your Office Calls and Focus Sessions?', excerpt:'Every acoustic pod spec sheet lists a dB figure — but what does it mean in practice? A 30 dB reduction cuts perceived loudness by 75%, turning a loud open office (75 dB) into the equivalent of a quiet library (45 dB). We translate ISO 23351 acoustic measurements into real-world scenarios — video calls, confidential HR conversations, and deep focus work — so you can evaluate soundproof pods in Dubai with confidence, not guesswork.', dateISO:'2026-03-22', dateDisplay:'Mar 2026', readTime:'5 min read', author:'SonicHive Team' },
  { href:'/blog/dubai-companies-acoustic-pods-2026', img:'images/Pods/All Pods Image/Dubai Sonichive Showroom.webp', imgAlt:'SonicHive Dubai showroom with acoustic pods', category:'UAE &amp; Dubai', title:"Why Dubai's Leading Organisations Are Investing in Acoustic Pods in 2026", excerpt:'From DIFC law firms requiring client confidentiality to tech scaleups in Dubai Internet City managing hybrid teams across time zones — acoustic pods have become standard workspace infrastructure across the UAE. We examine the business case: productivity ROI, talent retention, hybrid work compliance, and why pods are now a line item in fit-out budgets from Abu Dhabi to Riyadh. Includes real installation data from SonicHive projects across the Gulf.', dateISO:'2026-03-05', dateDisplay:'Mar 2026', readTime:'7 min read', author:'SonicHive Team' },
  { href:'/blog/acoustic-pod-size-guide', img:'images/Pods/All Pods Image/Modular Pods.webp', imgAlt:'Modular acoustic pod sizes S M L XL XXL', category:'Pod Guides', title:'Acoustic Pod Size Guide: How to Choose Between S, M, L, XL and XXL for Your Team in Dubai', excerpt:"Ordering the wrong size acoustic pod is one of the most common — and costly — mistakes in office fit-out projects across the UAE. Too small and your team avoids the pod; too large and you've wasted floor space. This complete buyer's guide covers footprint dimensions, occupancy capacity, use case mapping (solo focus, team calls, boardroom), and budget considerations for every SonicHive pod size — so you get it right the first time.", dateISO:'2026-02-18', dateDisplay:'Feb 2026', readTime:'6 min read', author:'SonicHive Team' },
  { href:'/blog/office-acoustics-guide-2026', img:'images/Pods/All Pods Image/VRT Large Office Pods.webp', imgAlt:'VRT acoustic pods in a large open-plan office', category:'Acoustics', title:'The Complete Guide to Office Acoustics in 2026: Why Silence Is the New Competitive Advantage', excerpt:'Open-plan offices across Dubai and the UAE are facing a hidden productivity crisis — ambient noise. We break down the science of sound propagation, speech intelligibility ratings, and why acoustic pods deliver measurable results without permanent structural change.', dateISO:'2026-05-15', dateDisplay:'May 2026', readTime:'8 min read', author:'SonicHive Editorial Team' },
];

function writePage(relDir, slug, html) {
  // Flat .html + clean-URL directory, matching build-static.js's own convention.
  fs.mkdirSync(path.join(PUBLIC, relDir), { recursive: true });
  fs.writeFileSync(path.join(PUBLIC, relDir, `${slug}.html`), html);
  const dir = path.join(PUBLIC, relDir, slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
}

function getAuthor(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM authors WHERE id = ?').get(id);
}

function getPublishedPosts() {
  return db.prepare("SELECT * FROM posts WHERE status = 'published' ORDER BY published_at DESC").all();
}

async function renderPost(postId) {
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  if (!post) return;
  const author = getAuthor(post.author_id) || { name: 'SonicHive Team', slug: 'sonichive-team' };
  const reviewedBy = post.reviewed_by_id ? getAuthor(post.reviewed_by_id) : null;

  const others = getPublishedPosts().filter(p => p.id !== post.id);
  const sameCategory = others.filter(p => p.category === post.category);
  const relatedPosts = (sameCategory.length >= 3 ? sameCategory : others).slice(0, 3);

  let faqPairs = [];
  if (post.faq_json) {
    try { faqPairs = JSON.parse(post.faq_json); } catch { faqPairs = []; }
  }

  const html = await ejs.renderFile(
    path.join(VIEWS, 'pages', 'blog', '_post-template.ejs'),
    {
      post,
      author,
      reviewedBy,
      relatedPosts,
      faqPairs,
      publishedDisplay: monthDisplayLong(post.published_at),
      readTime: readTimeMinutes(post.body_html),
    },
    { views: [VIEWS] }
  );
  writePage('blog', post.slug, html);
}

async function renderAuthorPage(authorId) {
  const author = getAuthor(authorId);
  if (!author) return;
  const posts = getPublishedPosts()
    .filter(p => p.author_id === author.id)
    .map(p => ({
      slug: p.slug, title: p.title, excerpt: p.excerpt, img: p.featured_image,
      category: p.category, dateDisplay: monthDisplay(p.published_at),
    }));

  const html = await ejs.renderFile(
    path.join(VIEWS, 'pages', 'authors', '_author-template.ejs'),
    { author, posts },
    { views: [VIEWS] }
  );
  writePage('authors', author.slug, html);
}

async function renderBlogListing() {
  const dbPosts = getPublishedPosts().map(p => {
    const author = getAuthor(p.author_id);
    return {
      href: `/blog/${p.slug}`,
      img: p.featured_image || 'images/Pods/All Pods Image/VR all pods.webp',
      imgAlt: p.title,
      category: p.category || 'Guides',
      title: p.title,
      excerpt: p.excerpt,
      dateISO: p.published_at,
      dateDisplay: monthDisplay(p.published_at),
      readTime: `${readTimeMinutes(p.body_html)} min read`,
      author: author ? author.name : 'SonicHive Team',
      _sortDate: p.published_at,
    };
  });

  const merged = [...dbPosts, ...LEGACY_POSTS.map(p => ({ ...p, _sortDate: p.dateISO }))]
    .sort((a, b) => (b._sortDate || '').localeCompare(a._sortDate || ''));

  const html = await ejs.renderFile(
    path.join(VIEWS, 'pages', 'blog.ejs'),
    { page: 'blog', posts: merged },
    { views: [VIEWS] }
  );
  fs.writeFileSync(path.join(PUBLIC, 'blog.html'), html);
  fs.mkdirSync(path.join(PUBLIC, 'blog'), { recursive: true });
  fs.writeFileSync(path.join(PUBLIC, 'blog', 'index.html'), html);
}

function ensureSitemapUrl(loc) {
  const sitemapPath = path.join(PUBLIC, 'sitemap.xml');
  let xml = fs.readFileSync(sitemapPath, 'utf-8');
  if (xml.includes(`<loc>${loc}</loc>`)) return;
  const entry = `  <url>\n    <loc>${loc}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>\n`;
  xml = xml.replace('</urlset>', entry + '</urlset>');
  fs.writeFileSync(sitemapPath, xml);
}

// Call this after creating/editing a post. Regenerates every static page
// this post affects, plus the listing, author page(s) and sitemap — only
// when the post is (or was) published; drafts never touch public/.
async function syncPost(postId) {
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  if (!post || post.status !== 'published') return;

  await renderPost(postId);
  await renderBlogListing();
  if (post.author_id) await renderAuthorPage(post.author_id);
  if (post.reviewed_by_id) await renderAuthorPage(post.reviewed_by_id);
  ensureSitemapUrl(`https://thesonichive.com/blog/${post.slug}/`);
  if (post.author_id) {
    const author = getAuthor(post.author_id);
    ensureSitemapUrl(`https://thesonichive.com/authors/${author.slug}/`);
  }
}

async function syncAuthor(authorId) {
  const author = getAuthor(authorId);
  if (!author || author.archived) return;
  await renderAuthorPage(authorId);
  ensureSitemapUrl(`https://thesonichive.com/authors/${author.slug}/`);
}

module.exports = { renderPost, renderAuthorPage, renderBlogListing, syncPost, syncAuthor, ensureSitemapUrl, LEGACY_POSTS };
