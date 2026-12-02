const jwt = require('jsonwebtoken');
const token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6NSwibmFtZSI6IkNoaW5uYSIsImVtYWlsIjoiY2hpbm5hQGdtYWlsLmNvbSIsImlzX2VtcGxveWVlIjp0cnVlLCJpc19hZG1pbiI6dHJ1ZSwiaXNfc3VwZXJhZG1pbiI6ZmFsc2UsImJyYW5jaCI6IkthZGFwYSBNYWluIiwicGVybWlzc2lvbnMiOnsiZmVhdHVyZXMiOlsiQ3VzdG9tZXIgUmVxdWVzdHMiLCJBdHRlbmRhbmNlIiwiQWxsIFRyYW5zYWN0aW9ucyIsIlBlbmRpbmcgUGF5bWVudHMiLCJFeHBlbnNlcyBNYW5hZ2VtZW50Il0sInNlcnZpY2VzIjpbXX0sImlhdCI6MTc4Njg4ODcyMCwiZXhwIjoxNzg2OTE3NTIwfQ.VNyVKHMFmYiKSz2p3bxfkd7fZy4Fz4SEL6ATYsk_jv0';
require('dotenv').config();
const SECRET = process.env.JWT_SECRET || 'moneyspot_secret';
console.log('Secret used:', SECRET);
try {
  const decoded = jwt.verify(token, SECRET);
  console.log('Decoded:', decoded);
} catch (err) {
  console.error('Verify failed:', err);
}
