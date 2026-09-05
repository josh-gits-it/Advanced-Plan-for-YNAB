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
			// A UTF-8 BOM is solely the 3-byte sequence [0xef, 0xbb, 0xbf] at the very start of the file (offset 0).
			if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
				console.log(`Removed BOM from ${file}`);
				fs.writeFileSync(fullPath, buf.subarray(3));
			}
		}
	}
}

removeBOM(extDir);
