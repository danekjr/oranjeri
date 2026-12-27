const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const selfsigned = require('selfsigned');

const PORT = 8443;
const CERT_FILE = 'cert.pem';
const KEY_FILE  = 'key.pem';

function getLocalIPs() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) ips.push(iface.address);
    }
  }
  return ips;
}

async function ensureCert(ips) {
  if (fs.existsSync(CERT_FILE) && fs.existsSync(KEY_FILE)) {
    console.log('Сертификат уже существует.');
    return;
  }
  console.log('Генерация сертификата через selfsigned...');

  const attrs = [{ name: 'commonName', value: 'greenhouse.local' }];
  const altNames = [
    { type: 2, value: 'localhost' },
    ...ips.map(ip => ({ type: 7, ip }))
  ];

  // selfsigned v5+ возвращает Promise
  const pems = await selfsigned.generate(attrs, {
    days: 365,
    keySize: 2048,
    algorithm: 'sha256',
    extensions: [{ name: 'subjectAltName', altNames }]
  });

  fs.writeFileSync(KEY_FILE, pems.private);
  fs.writeFileSync(CERT_FILE, pems.cert);
  console.log('Сертификат сгенерирован.');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript',
  '.css':  'text/css',
  '.json': 'application/json',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon'
};

async function start() {
  const ips = getLocalIPs();
  await ensureCert(ips);

  const options = {
    key: fs.readFileSync(KEY_FILE),
    cert: fs.readFileSync(CERT_FILE)
  };

  const server = https.createServer(options, (req, res) => {
    let urlPath = decodeURIComponent(req.url.split('?')[0]);
    if (urlPath === '/') urlPath = '/index.html';
    const filePath = path.join(__dirname, urlPath);
    if (!filePath.startsWith(__dirname)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found: ' + urlPath);
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(data);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log('\nСервер запущен:');
    console.log(`  https://localhost:${PORT}`);
    ips.forEach(ip => console.log(`  https://${ip}:${PORT}`));
    console.log('\nОткройте ссылку в Chrome/Edge на любом устройстве в этой Wi-Fi сети.');
    console.log('При первом открытии браузер покажет предупреждение о сертификате —');
    console.log('нажмите «Дополнительно» → «Перейти на сайт всё равно».');
  });
}

start().catch(err => {
  console.error('Ошибка запуска сервера:', err);
  process.exit(1);
});