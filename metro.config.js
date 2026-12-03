// Metro 配置。只多做一件事：把 tslib 指到它的 ES 模块版本。
//
// echarts / zrender 依赖 tslib。Metro 按 package exports 会解析到 tslib/modules/index.js，
// 那个文件用默认导入去读 CommonJS 版本，打包后拿到 undefined，一运行就报
// 「Cannot destructure property '__extends' of 'tslib.default'」。
const path = require('path');

const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// tslib 的 exports 没有公开这个文件，不能用 require.resolve，直接拼路径
const tslibEsm = path.join(__dirname, 'node_modules', 'tslib', 'tslib.es6.js');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'tslib') return { type: 'sourceFile', filePath: tslibEsm };
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
