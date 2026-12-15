const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = config => withAppBuildGradle(config, next => {
  const contents = next.modResults.contents;
  if (contents.includes('AVE_KEYSTORE_FILE')) return next;
  const signing = '    signingConfigs {';
  const template = /(^\s*\/\/ Caution! In production[^\n]*\n[^\n]*\n)(\s*)signingConfig signingConfigs\.debug/m;
  if (!contents.includes(signing) || !template.test(contents)) {
    throw new Error('Review the Android signing plugin after changing the Expo SDK.');
  }
  next.modResults.contents = contents.replace(signing, signing + `
        aveRelease {
            def keyFile = System.getenv('AVE_KEYSTORE_FILE')
            if (keyFile) {
                storeFile file(keyFile)
                storePassword System.getenv('AVE_SIGNING_PASSWORD')
                keyAlias 'ave-price'
                keyPassword System.getenv('AVE_SIGNING_PASSWORD')
            }
        }`)
    .replace(template, (_, _comment, indent) => indent + 'signingConfig signingConfigs.aveRelease');
  return next;
});
