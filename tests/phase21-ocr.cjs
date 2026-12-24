// Run via node --require tsx/cjs tests/phase21-ocr.cjs against local Vite with Playwright + Edge.
const { chromium } = require('playwright');
const {
  buildMinimalSyntheticPdf,
  computeCharacterErrorRate,
} = require('../server/extraction/evaluation.ts');
const sharp = require('sharp');
function scanPDF(jpeg) {
  const bytes = ['%PDF-1.4\n'];
  const offsets = [];
  const length = () => Buffer.byteLength(bytes.join(''), 'latin1');
  function object(s) {
    offsets.push(length());
    bytes.push(offsets.length + ' 0 obj\n' + s + '\nendobj\n');
  }
  object('<< /Type /Catalog /Pages 2 0 R >>');
  object('<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
  object(
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 300] /Resources << /XObject << /Im 4 0 R >> >> /Contents 5 0 R >>',
  );
  object(
    '<< /Type /XObject /Subtype /Image /Width 1200 /Height 600 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
      jpeg.length +
      ' >>\nstream\n' +
      jpeg.toString('latin1') +
      '\nendstream',
  );
  const ops = 'q 600 0 0 300 0 0 cm /Im Do Q';
  object('<< /Length ' + ops.length + ' >>\nstream\n' + ops + '\nendstream');
  const at = length();
  bytes.push(
    'xref\n0 6\n0000000000 65535 f \n' +
      offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
      'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' +
      at +
      '\n%%EOF',
  );
  return Buffer.from(bytes.join(''), 'latin1');
}
(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  try {
    const p = await b.newPage();
    await p.routeWebSocket(/.*/, () => {});
    await p.route('**/*', (r) =>
      r.request().url().startsWith('http://localhost:3000/') && !r.request().url().includes('/api/')
        ? r.continue()
        : r.abort(),
    );
    await p.goto('http://localhost:3000/');
    const nic = {
      full_legal_name: 'Test Applicant',
      nic_number: '199000100001',
      date_of_birth: '1990-01-01',
    };
    const bank = {
      bank_name: 'Example Bank',
      bank_branch: 'Central',
      account_holder_name: 'Test Applicant',
      dividend_bank_account: '0012345678',
    };
    const rows = [];
    for (const name of [
      'new',
      'old',
      'sinhala',
      'tamil',
      'blur',
      'rotated',
      'dark',
      'crop',
      'passbook',
      'nativePDF',
      'scannedPDF',
      'recovery',
    ]) {
      const banking = ['passbook', 'nativePDF', 'scannedPDF'].includes(name);
      const expected = banking ? bank : { ...nic };
      if (name === 'old') expected.nic_number = '900010001V';
      const label = name === 'sinhala' ? 'නම' : name === 'tamil' ? 'பெயர்' : 'Full name';
      if (name === 'sinhala') expected.full_legal_name = 'සමන් පෙරේරා';
      if (name === 'tamil') expected.full_legal_name = 'குமார் ராஜா';
      const lines = banking
        ? [
            'Bank name: Example Bank',
            'Branch: Central',
            'Account holder: Test Applicant',
            'Account number: 0012345678',
          ]
        : [label + ': ' + expected.full_legal_name, 'NIC: ' + expected.nic_number, 'DOB: 1990-01-01'];
      const raw = await p.evaluate((lines) => {
        const c = document.createElement('canvas');
        c.width = 1200;
        c.height = 600;
        const g = c.getContext('2d');
        g.fillStyle = 'white';
        g.fillRect(0, 0, 1200, 600);
        g.font = '42px Arial';
        g.fillStyle = 'black';
        lines.forEach((l, i) => g.fillText(l, 60, 110 + i * 90));
        return c.toDataURL().split(',')[1];
      }, lines);
      let image = sharp(Buffer.from(raw, 'base64'));
      if (name === 'blur') image = image.blur(4);
      if (name === 'rotated') image = image.rotate(90);
      if (name === 'dark') image = image.modulate({ brightness: 0.22 });
      if (name === 'crop') image = image.extract({ top: 0, left: 0, width: 300, height: 600 });
      const file =
        name === 'nativePDF'
          ? buildMinimalSyntheticPdf([{ lines }])
          : name === 'scannedPDF'
            ? scanPDF(await image.jpeg().toBuffer())
            : await image.png().toBuffer();
      const { d, ms } = await p.evaluate(
        async ({ data, banking }) => {
          const { scanFile } = await import('/src/lib/documents/scan.ts');
          const f = new File([Uint8Array.from(atob(data), (s) => s.charCodeAt(0))], 'fixture');
          const d = {};
          const start = performance.now();
          await scanFile(
            f,
            banking ? 'bank_proof' : 'nic_front',
            AbortSignal.timeout(120000),
            () => {},
            (fields) => Object.assign(d, fields),
          );
          return { d, ms: Math.round(performance.now() - start) };
        },
        { data: file.toString('base64'), banking },
      );
      let hits = 0,
        errors = 0,
        chars = 0;
      const missed = [];
      for (const [k, v] of Object.entries(expected)) {
        const result = d[k]?.value || '';
        if (result === v) hits++;
        else missed.push(k);
        chars += v.length;
        errors += Math.round(computeCharacterErrorRate(v, result) * v.length);
      }
      rows.push({
        name,
        hits,
        total: Object.keys(expected).length,
        errors,
        chars,
        ms,
        missed,
        provenance: Object.values(d).every((f) => !!f.source && f.page === 1),
      });
      console.log(JSON.stringify(rows.at(-1)));
    }
    require('fs').writeFileSync('phase21-ocr.log', JSON.stringify(rows));
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
