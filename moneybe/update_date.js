const fs = require('fs');
const file = '/Users/hemanthkancharla/moneybe/routes/dashboard.js';
let content = fs.readFileSync(file, 'utf8');

content = content.replace(
  "WHERE u.branch = $1 \n       ORDER BY a.date DESC LIMIT 200`,\n      [branch]",
  "WHERE u.branch = $1 AND a.date = $2\n       ORDER BY a.created_at DESC`,\n      [branch, req.query.date || new Date().toISOString().split('T')[0]]"
);

fs.writeFileSync(file, content);
console.log('Fixed date filter');
