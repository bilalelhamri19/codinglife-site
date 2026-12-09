const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.resolve(__dirname, '..');

function walkHtml(dir) {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'scripts') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(walkHtml(p));
    else if (e.name.endsWith('.html')) out.push(path.relative(root, p).replace(/\\/g, '/'));
  }
  return out.sort();
}

const htmlFiles = walkHtml(root);
const jsFiles = ['site-polish.js', 'docs.js', 'sw.js'];

for (const js of jsFiles) {
  new vm.Script(fs.readFileSync(path.join(root, js), 'utf8'), { filename: js });
}

let inlineScriptsChecked = 0;
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  const scriptRe = /<script([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  let i = 0;
  while ((m = scriptRe.exec(html)) !== null) {
    i++;
    if (/\bsrc\s*=|application\/ld\+json/i.test(m[1])) continue;
    const body = m[2].trim();
    if (body) {
      new vm.Script(body, { filename: `${file}#script${i}` });
      inlineScriptsChecked++;
    }
  }
}

const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
assert.ok(Array.isArray(vercel.headers) && vercel.headers.length > 0, 'vercel.json headers invalid');

const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
const smUrls = [...sitemap.matchAll(/<loc>https:\/\/codinglife1\.vercel\.app\/([^<]*)<\/loc>/g)].map(m => m[1] || 'index.html');
for (const u of smUrls) {
  assert.ok(fs.existsSync(path.join(root, u)), `Missing file in sitemap: ${u}`);
}
for (const f of htmlFiles) {
  if (f !== '404.html' && !f.startsWith('google')) {
    assert.ok(smUrls.includes(f), `HTML page missing from sitemap.xml: ${f}`);
  }
}

const blog = fs.readFileSync(path.join(root, 'blog.html'), 'utf8');
const heroHref = blog.match(/blog-hero[\s\S]*?href="([^"]+)"/)[1];
const cardHrefs = [...blog.matchAll(/<a href="([^"]+)" class="blog-card"/g)].map(m => m[1]);
const allBlogHrefs = [heroHref, ...cardHrefs];
assert.strictEqual(new Set(allBlogHrefs).size, allBlogHrefs.length, 'Duplicate blog card/hero article');
const blogImgs = [...blog.matchAll(/photo-[a-zA-Z0-9-]+/g)].map(m => m[0]);
assert.strictEqual(new Set(blogImgs).size, blogImgs.length, 'Duplicate blog image');

const sqlHtml = fs.readFileSync(path.join(root, 'sql-playground.html'), 'utf8');
assert.ok(!/new\s+Function\s*\(|\beval\s*\(/.test(sqlHtml), 'Unsafe eval/Function in sql-playground.html');

console.log(`PASS: ${jsFiles.length} JS files, ${inlineScriptsChecked} inline scripts (${htmlFiles.length} HTML), ${smUrls.length} sitemap URLs, ${allBlogHrefs.length} unique blog posts.`);
