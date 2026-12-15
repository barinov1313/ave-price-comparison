const fs = require('node:fs');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const generated = path.join(__dirname, 'embedded-calculator.generated.js');
const assets = JSON.stringify({
  html: fs.readFileSync(path.join(__dirname, 'assets', 'calculator.html'), 'utf8'),
  banner: fs.readFileSync(path.join(__dirname, 'assets', 'ave-banner.png')).toString('base64'),
});
const contents = 'module.exports = ' + assets + ';\n';

if (!fs.existsSync(generated) || fs.readFileSync(generated, 'utf8') !== contents) {
  fs.writeFileSync(generated, contents);
}

module.exports = getDefaultConfig(__dirname);
