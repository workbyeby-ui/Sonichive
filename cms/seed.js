// One-time setup: creates the first CMS admin account.
// Run with:  node cms/seed.js
// Or non-interactively:  ADMIN_NAME="Jane" ADMIN_EMAIL="jane@thesonichive.com" ADMIN_PASSWORD="..." node cms/seed.js
const readline = require('readline');
const bcrypt = require('bcrypt');
const db = require('./db');

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    if (!hidden) {
      rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); });
      return;
    }
    // Basic masked input for passwords typed directly into the terminal.
    const stdin = process.stdin;
    process.stdout.write(question);
    let input = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (char) => {
      if (char === '\n' || char === '\r' || char === '\u0004') {
        stdin.setRawMode(false);
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        rl.close();
        resolve(input.trim());
      } else if (char === '\u0003') {
        process.exit(1);
      } else if (char === '\u007f') {
        input = input.slice(0, -1);
      } else {
        input += char;
      }
    };
    stdin.on('data', onData);
  });
}

(async () => {
  const existing = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (existing > 0) {
    console.log(`There are already ${existing} CMS user(s). Add more from /admin/users once logged in.`);
    process.exit(0);
  }

  const name = process.env.ADMIN_NAME || await ask('Admin name: ');
  const email = (process.env.ADMIN_EMAIL || await ask('Admin email: ')).toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || await ask('Admin password: ', { hidden: true });

  if (!name || !email || !password || password.length < 8) {
    console.error('Name, email and an 8+ character password are all required.');
    process.exit(1);
  }

  const password_hash = bcrypt.hashSync(password, 12);
  db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(name, email, password_hash, 'admin');

  console.log(`\nCreated admin account for ${email}. Log in at /admin/login.`);
  process.exit(0);
})();
