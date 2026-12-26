const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { withUnistylesConfig } = require("react-native-unistyles/metro");
const { getBundleModeMetroConfig } = require("react-native-worklets/bundleMode");

const config = getDefaultConfig(__dirname);

// オンボーディングの 3D モデル（glTF バイナリ）を、画像と同じくアセットとして同梱し、expo-asset で読む。
config.resolver.assetExts.push("glb");

// budoux は、HTML を読む dom.js を Node では linkedom で、ブラウザでは window.DOMParser で動かす。
// その切り替えは package.json の browser フィールドにあるが、Metro はこの差し替えをしないので、
// そのままではアプリに linkedom が丸ごと入る。アプリは文節に分ける処理しか使わず、HTML は読まない。
// そこで DOM を読み込まない dom-browser.js に差し替える。
const upstreamResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstreamResolveRequest ?? context.resolveRequest;
  const fromBudoux = context.originModulePath.includes(`${path.sep}budoux${path.sep}`);
  return resolve(
    context,
    fromBudoux && moduleName === "./dom.js" ? "./dom-browser.js" : moduleName,
    platform,
  );
};

// worklets の Bundle Mode（babel.config.js）。worklet ごとに作るモジュールを解決し、worklet のスレッドへバンドルを渡す
module.exports = withUnistylesConfig(getBundleModeMetroConfig(config));
