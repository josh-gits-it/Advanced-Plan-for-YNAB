import * as fs from 'fs';
import * as path from 'path';

const extDir = path.resolve(__dirname, '../../extension');

function removeBOM(dir: string) {
	const files = fs.readdirSync(dir);
	for (const file of files) {
		const fullPath = path.join(dir, file);
		if (fs.statSync(fullPath).isDirectory()) {
			removeBOM(fullPath);
		} else if (file.endsWith('.js') || file.endsWith('.css')) {
			const buf = fs.readFileSync(fullPath);
			let newBuf = Buffer.alloc(0);
			let start = 0;
			for (let i = 0; i < buf.length - 2; i++) {
				if (buf[i] === 0xef && buf[i + 1] === 0xbb && buf[i + 2] === 0xbf) {
					newBuf = Buffer.concat([newBuf, buf.subarray(start, i)]);
					start = i + 3;
					i += 2;
				}
			}
			newBuf = Buffer.concat([newBuf, buf.subarray(start)]);

			// Also replace EF BF BF if it somehow exists
			let cleanBuf = Buffer.alloc(0);
			let s2 = 0;
			for (let i = 0; i < newBuf.length - 2; i++) {
				if (newBuf[i] === 0xef && newBuf[i + 1] === 0xbf && newBuf[i + 2] === 0xbf) {
					cleanBuf = Buffer.concat([cleanBuf, newBuf.subarray(s2, i)]);
					s2 = i + 3;
					i += 2;
				}
			}
			cleanBuf = Buffer.concat([cleanBuf, newBuf.subarray(s2)]);

			// If file length changed, we removed something
			if (cleanBuf.length !== buf.length) {
				console.log(`Removed BOM or invalid characters from ${file}`);
				fs.writeFileSync(fullPath, cleanBuf);
			}
		}
	}
}

removeBOM(extDir);
