// PDF 읽기 라이브러리(pdf.js)를 앱 안에 넣는다. 인터넷 없이도 PDF를 열기 위해서다
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
const S = 'node_modules/pdfjs-dist', D = 'www/pdf';
rmSync(D, { recursive: true, force: true });
for (const d of ['', '/wasm', '/cmaps', '/standard_fonts']) mkdirSync(D + d, { recursive: true });
cpSync(`${S}/legacy/build/pdf.min.mjs`, `${D}/pdf.js`);
cpSync(`${S}/legacy/build/pdf.worker.min.mjs`, `${D}/pdf.worker.js`);
cpSync(`${S}/LICENSE`, `${D}/LICENSE`);
for (const f of readdirSync(`${S}/wasm`)) if (!/quickjs/i.test(f)) cpSync(`${S}/wasm/${f}`, `${D}/wasm/${f}`);
for (const f of readdirSync(`${S}/cmaps`)) if (/KS|Korea|^LICENSE/.test(f)) cpSync(`${S}/cmaps/${f}`, `${D}/cmaps/${f}`);
cpSync(`${S}/standard_fonts`, `${D}/standard_fonts`, { recursive: true });
