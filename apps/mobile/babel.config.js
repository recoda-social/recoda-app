/**
 * worklets の Bundle Mode を使う（オンボーディングの机の 3D を、JS スレッドとは別の worklet のスレッドで動かすため）。
 * Bundle Mode では、worklet のスレッドがアプリの JS のバンドルを丸ごと読み込み、three.js や cannon-es を
 * そのスレッドで動かせる。worklets の Babel プラグインは babel-preset-expo に足させず、ここで bundleMode を付けて足す
 * （プリセットにも足させると、プラグインが 2 回かかる）。
 * https://docs.swmansion.com/react-native-worklets/docs/bundleMode/setup/
 */
/** @type {import('react-native-worklets/plugin').PluginOptions} */
const workletsPluginOptions = {
  bundleMode: true,
  importForwarding: {
    // 机の worklet（desk-thread.ts）が import する机のモジュールを、worklet のスレッドで読み込む
    relativePaths: ["src/screens/onboarding/desk"],
  },
};

module.exports = function (api) {
  api.cache(true);
  return {
    presets: [["babel-preset-expo", { worklets: false, reanimated: false }]],
    plugins: [["react-native-worklets/plugin", workletsPluginOptions]],
  };
};
