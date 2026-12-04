#!/usr/bin/env node
/**
 * 让 expo prebuild 生成的 android/app/build.gradle 用正式密钥签 release 包。
 *
 * 模板里 release 用的是 debug.keystore —— 那把密钥是公开的，谁都能拿它签一个同名的包覆盖安装。
 * 这里加一个 signingConfigs.release，密钥路径和密码都从环境变量读（不写进文件）：
 *   TW_KEYSTORE_FILE      keystore 的绝对路径（PKCS12）
 *   TW_KEYSTORE_PASSWORD  keystore 密码（PKCS12 的密钥密码和它相同）
 *   TW_KEY_ALIAS          密钥别名
 * 在 prebuild 之后、assembleRelease 之前运行：node scripts/release-signing.js [build.gradle 路径]
 */
const fs = require('fs');
const path = require('path');

const RELEASE_CONFIG = `        release {
            storeFile file(System.getenv('TW_KEYSTORE_FILE'))
            storePassword System.getenv('TW_KEYSTORE_PASSWORD')
            keyAlias System.getenv('TW_KEY_ALIAS')
            keyPassword System.getenv('TW_KEYSTORE_PASSWORD')
        }
`;

/** 返回改好的 build.gradle 文本；模板对不上就抛错（宁可打包失败，也不要悄悄签成 debug）。 */
function patch(src) {
  if (src.includes("System.getenv('TW_KEYSTORE_FILE')")) return src; // 已经改过
  const open = src.indexOf('    signingConfigs {\n');
  if (open < 0) throw new Error('build.gradle 里找不到 signingConfigs 块');
  const insertAt = open + '    signingConfigs {\n'.length;
  let out = src.slice(0, insertAt) + RELEASE_CONFIG + src.slice(insertAt);

  const rel = out.search(/\n {8}release \{\n(?! {12}storeFile)/); // buildTypes 里的 release
  if (rel < 0) throw new Error('build.gradle 里找不到 buildTypes.release');
  const end = out.indexOf('\n        }', rel + 1);
  const block = out.slice(rel, end);
  if (!block.includes('signingConfig signingConfigs.debug')) {
    throw new Error('buildTypes.release 里没有 signingConfig signingConfigs.debug，模板变了');
  }
  return (
    out.slice(0, rel) +
    block.replace('signingConfig signingConfigs.debug', 'signingConfig signingConfigs.release') +
    out.slice(end)
  );
}

function main() {
  for (const k of ['TW_KEYSTORE_FILE', 'TW_KEYSTORE_PASSWORD', 'TW_KEY_ALIAS']) {
    if (!process.env[k]) throw new Error(`缺环境变量 ${k}`);
  }
  if (!fs.existsSync(process.env.TW_KEYSTORE_FILE)) {
    throw new Error('TW_KEYSTORE_FILE 指的文件不存在');
  }
  const file = process.argv[2] || path.join('android', 'app', 'build.gradle');
  fs.writeFileSync(file, patch(fs.readFileSync(file, 'utf8')));
  console.log(`release 包改用正式密钥签名：${file}`);
}

module.exports = { patch };

if (require.main === module) {
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
