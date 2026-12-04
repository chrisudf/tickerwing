import { describe, expect, test } from '@jest/globals';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { patch } = require('../scripts/release-signing') as { patch: (src: string) => string };

// expo prebuild 生成的 android/app/build.gradle 里相关的一段（SDK 55 模板）
const GRADLE = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            def enableShrinkResources = findProperty('android.enableShrinkResourcesInReleaseBuilds') ?: 'false'
            shrinkResources enableShrinkResources.toBoolean()
        }
    }
}
`;

describe('release 包改用正式密钥', () => {
  test('加 signingConfigs.release，密码从环境变量读', () => {
    const out = patch(GRADLE);
    expect(out).toContain("storeFile file(System.getenv('TW_KEYSTORE_FILE'))");
    expect(out).toContain("keyAlias System.getenv('TW_KEY_ALIAS')");
    expect(out).toContain("storeFile file('debug.keystore')"); // debug 那份留着
  });

  test('只改 buildTypes.release，debug 构建照旧用 debug 密钥', () => {
    const out = patch(GRADLE);
    const debugType = out.slice(out.indexOf('    buildTypes {'), out.indexOf('        release {\n            //'));
    expect(debugType).toContain('signingConfig signingConfigs.debug');
    const releaseType = out.slice(out.indexOf('        release {\n            //'));
    expect(releaseType).toContain('signingConfig signingConfigs.release');
    expect(releaseType).not.toContain('signingConfigs.debug');
  });

  test('跑两次结果一样', () => {
    expect(patch(patch(GRADLE))).toBe(patch(GRADLE));
  });

  test('只是文本里提到了环境变量，不算改过：报错而不是放过', () => {
    const noisy = GRADLE.replace('android {\n', "android {\n    // System.getenv('TW_KEYSTORE_FILE')\n");
    expect(() => patch(noisy)).toThrow('不敢再改');
    const half = patch(GRADLE).replace('signingConfig signingConfigs.release', 'signingConfig signingConfigs.debug');
    expect(() => patch(half)).toThrow('不敢再改');
  });

  test('模板对不上就报错，不悄悄签成 debug', () => {
    expect(() => patch('android {\n}\n')).toThrow('signingConfigs');
    const noDebugSigning = GRADLE.replace(
      '            // see https://reactnative.dev/docs/signed-apk-android.\n            signingConfig signingConfigs.debug\n',
      '',
    );
    expect(() => patch(noDebugSigning)).toThrow('模板变了');
  });
});
